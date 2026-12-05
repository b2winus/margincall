import {
	AbstractInputSuggest, App, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder, normalizePath,
} from "obsidian";
import LZString from "lz-string";

// ---------- Payload sent by the MarginCall MarginNote add-on ----------
interface MNComment { type: string; text: string }
interface MNNote {
	id: string;
	parentId: string | null;
	title: string;
	excerpt: string;
	hasImage: boolean;
	comments: MNComment[];
	color: number;
	page: number;
	docMd5: string;
	created: string | null;
	modified: string | null;
}
interface MNPayload {
	v: number;
	app: string;
	mode?: "all" | "selection";   // v1 payloads have no mode → treated as "all"
	notebook: { id: string; title: string };
	docs: Record<string, { title: string }>;
	notes: MNNote[];
}

// What the plugin remembers per study set, so "selected cards" can be merged in.
interface StoredNotebook {
	title: string;
	path: string;
	docs: Record<string, { title: string }>;
	cards: Record<string, MNNote>;
	lastImport: string;
}

interface MarginCallSettings {
	folder: string;
	urlScheme: string;
}
interface MarginCallData {
	settings: MarginCallSettings;
	notebooks: Record<string, StoredNotebook>;
}

const DEFAULT_SETTINGS: MarginCallSettings = {
	folder: "MarginNote",
	urlScheme: "marginnote4app",
};

const START = "%% margincall:start %%";
const END = "%% margincall:end %%";

// MarginNote colorIndex (0–15) → callout suffix.
const COLORS = [
	"light-yellow", "light-green", "light-blue", "light-red",
	"yellow", "green", "blue", "red",
	"orange", "dark-green", "dark-blue", "dark-red",
	"white", "light-gray", "dark-gray", "purple",
];

export default class MarginCallPlugin extends Plugin {
	data: MarginCallData;
	get conf() { return this.data.settings; }

	async onload() {
		await this.loadAll();
		this.addSettingTab(new MarginCallSettingTab(this.app, this));

		// Ribbon button → MarginCall panel
		this.addRibbonIcon("highlighter", "MarginCall", () => new MarginCallModal(this.app, this).open());

		this.addCommand({
			id: "open-panel",
			name: "패널 열기 (사용법·가져온 학습집)",
			callback: () => new MarginCallModal(this.app, this).open(),
		});
		this.addCommand({
			id: "import-from-clipboard",
			name: "클립보드에서 가져오기",
			callback: () => this.safely(() => this.importFromClipboard()),
		});
		this.addCommand({
			id: "open-marginnote",
			name: "MarginNote 열기",
			callback: () => this.openMarginNote(),
		});

		// obsidian://margincall?d=<lz-compressed JSON>   or   ?clipboard=1
		this.registerObsidianProtocolHandler("margincall", (params) => this.safely(async () => {
			if (params.d) await this.importPayload(this.decode(params.d));
			else if (params.clipboard) await this.importFromClipboard();
			else new Notice("MarginCall: 받은 데이터가 없습니다.");
		}));
	}

	async safely(fn: () => Promise<void>) {
		try { await fn(); } catch (e) {
			console.error("MarginCall", e);
			new Notice(`MarginCall 가져오기 실패: ${(e as Error).message}`, 8000);
		}
	}

	openMarginNote() {
		window.open(`${this.conf.urlScheme || "marginnote4app"}://`);
	}

	// Accepts raw JSON or an LZ-string (URI-safe) compressed payload.
	decode(raw: string): MNPayload {
		const s = raw.trim();
		const json = s.startsWith("{") ? s : LZString.decompressFromEncodedURIComponent(s);
		if (!json) throw new Error("데이터를 해석할 수 없습니다");
		const p = JSON.parse(json) as MNPayload;
		if (!p || !Array.isArray(p.notes) || !p.notebook) throw new Error("MarginCall 형식이 아닙니다");
		return p;
	}

	async importFromClipboard() {
		let text = "";
		try {
			text = await navigator.clipboard.readText();
		} catch (e) {
			new Notice("클립보드를 읽지 못했습니다. 리본의 MarginCall 버튼 → '클립보드에서 가져오기'를 눌러 주세요.", 8000);
			return;
		}
		if (!text.trim()) { new Notice("클립보드가 비어 있습니다."); return; }
		await this.importPayload(this.decode(text));
	}

	async importPayload(p: MNPayload) {
		const mode = p.mode || "all";
		const id = p.notebook.id;
		const prev = this.data.notebooks[id];

		// Merge cards: "all" replaces the set, "selection" adds/updates.
		const cards: Record<string, MNNote> = mode === "all" ? {} : { ...(prev?.cards || {}) };
		let added = 0, updated = 0;
		for (const n of p.notes) {
			if (prev?.cards[n.id]) updated++; else added++;
			cards[n.id] = n;
		}
		const removed = mode === "all" && prev
			? Object.keys(prev.cards).filter(k => !cards[k]).length : 0;

		const docs = { ...(prev?.docs || {}), ...(p.docs || {}) };
		const title = p.notebook.title || prev?.title || id;

		const folder = normalizePath(this.conf.folder || "MarginNote");
		await this.ensureFolder(folder);
		const block = this.render(Object.values(cards), docs);

		let file = this.findNote(id, prev?.path, folder);
		if (file) {
			const content = await this.app.vault.read(file);
			const s = content.indexOf(START), e = content.indexOf(END);
			const next = (s >= 0 && e > s)
				? content.slice(0, s) + block + content.slice(e + END.length)
				: content.trimEnd() + "\n\n" + block + "\n";
			await this.app.vault.modify(file, next);
		} else {
			const base = sanitize(title) || "MarginNote";
			let path = normalizePath(`${folder}/${base}.md`);
			let i = 2;
			while (this.app.vault.getAbstractFileByPath(path)) path = normalizePath(`${folder}/${base} ${i++}.md`);
			file = await this.app.vault.create(path, block + "\n");
		}

		const now = window.moment().format("YYYY-MM-DD HH:mm");
		await this.app.fileManager.processFrontMatter(file, (fm) => {
			fm["mn-notebook-id"] = id;
			fm["mn-notebook"] = title;
			fm["mn-cards"] = Object.keys(cards).length;
			fm["mn-imported"] = now;
		});

		this.data.notebooks[id] = { title, path: file.path, docs, cards, lastImport: now };
		await this.saveAll();

		await this.app.workspace.getLeaf(false).openFile(file);
		const parts = [`새 카드 ${added}개`, `갱신 ${updated}개`];
		if (removed) parts.push(`삭제 ${removed}개`);
		new Notice(`MarginCall: '${title}' ${mode === "all" ? "전체" : "선택"} 가져오기 완료\n${parts.join(" · ")}`, 6000);
	}

	// Find the study set's note: remembered path → frontmatter id anywhere in the vault.
	findNote(id: string, rememberedPath: string | undefined, folder: string): TFile | null {
		if (rememberedPath) {
			const f = this.app.vault.getAbstractFileByPath(rememberedPath);
			if (f instanceof TFile) return f;
		}
		for (const f of this.app.vault.getMarkdownFiles()) {
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
			if (fm && fm["mn-notebook-id"] === id) return f;
		}
		return null;
	}

	async ensureFolder(path: string) {
		const existing = this.app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFolder) return;
		if (!existing) await this.app.vault.createFolder(path);
	}

	render(all: MNNote[], docs: Record<string, { title: string }>): string {
		const scheme = this.conf.urlScheme || "marginnote4app";
		const groups = new Map<string, MNNote[]>();
		for (const n of all) {
			if (!n.excerpt && !n.title && !n.hasImage && !(n.comments || []).some(c => c.text)) continue;
			const k = n.docMd5 || "";
			if (!groups.has(k)) groups.set(k, []);
			groups.get(k)!.push(n);
		}

		const out: string[] = [START];
		for (const [md5, notes] of groups) {
			notes.sort((a, b) => (a.page || 0) - (b.page || 0) || String(a.created).localeCompare(String(b.created)));
			const docTitle = (md5 && docs[md5]?.title) || (md5 ? "문서" : "문서 없는 카드");
			out.push("", `## ${docTitle}`, "");
			for (const n of notes) {
				const color = COLORS[n.color] ?? "yellow";
				const head = [n.page ? `p.${n.page}` : "", n.title || ""].filter(Boolean).join(" · ");
				const lines: string[] = [`> [!mn-${color}] ${head}`.trimEnd()];
				if (n.excerpt) for (const l of n.excerpt.split(/\r?\n/)) lines.push(`> ${l}`);
				if (n.hasImage && !n.excerpt) lines.push("> *(이미지 발췌 — 다음 버전에서 지원)*");
				const comments = (n.comments || []).filter(c => c.text && c.text.trim());
				if (comments.length) {
					lines.push(">");
					for (const c of comments) {
						const cl = c.text.trim().split(/\r?\n/);
						lines.push(`> **메모** ${cl[0]}`);
						for (const l of cl.slice(1)) lines.push(`> ${l}`);
					}
				}
				lines.push(`> [MarginNote에서 열기](${scheme}://note/${n.id})`);
				out.push(lines.join("\n"), "");
			}
		}
		out.push(END);
		return out.join("\n");
	}

	async loadAll() {
		const raw = (await this.loadData()) || {};
		// v0.0.1–0.0.2 stored settings at the top level
		const legacy = raw.settings ? {} : { folder: raw.folder, urlScheme: raw.urlScheme };
		const settings = Object.assign({}, DEFAULT_SETTINGS,
			Object.fromEntries(Object.entries(legacy).filter(([, v]) => v !== undefined)),
			raw.settings || {});
		this.data = { settings, notebooks: raw.notebooks || {} };
	}
	async saveAll() { await this.saveData(this.data); }
}

function sanitize(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

// ---------- Ribbon panel: how-to + imported study sets ----------
class MarginCallModal extends Modal {
	constructor(app: App, private plugin: MarginCallPlugin) { super(app); }

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("margincall-modal");
		this.titleEl.setText("MarginCall");

		contentEl.createEl("p", {
			cls: "margincall-lead",
			text: "MarginNote의 하이라이트·메모를 Obsidian 노트로 가져옵니다. 보내는 쪽은 MarginNote 애드온, 받는 쪽은 이 플러그인입니다.",
		});

		const steps = contentEl.createEl("ol", { cls: "margincall-steps" });
		steps.createEl("li", { text: "MarginNote에서 학습집을 엽니다." });
		steps.createEl("li", { text: "애드온(확장) 막대에서 MarginCall 아이콘을 누릅니다." });
		steps.createEl("li", { text: "‘학습집 전체 보내기’ 또는 ‘선택한 카드만 보내기’를 고릅니다." });
		steps.createEl("li", { text: "Obsidian이 열리며 학습집 노트가 만들어지거나 갱신됩니다." });

		new Setting(contentEl)
			.addButton(b => b.setButtonText("MarginNote 열기").setCta().onClick(() => {
				this.plugin.openMarginNote(); this.close();
			}))
			.addButton(b => b.setButtonText("클립보드에서 가져오기").onClick(async () => {
				this.close(); await this.plugin.safely(() => this.plugin.importFromClipboard());
			}));

		contentEl.createEl("h4", { text: "가져온 학습집" });
		const books = Object.values(this.plugin.data.notebooks)
			.sort((a, b) => b.lastImport.localeCompare(a.lastImport));
		if (!books.length) {
			contentEl.createEl("p", { cls: "margincall-empty", text: "아직 가져온 학습집이 없습니다." });
		} else {
			const list = contentEl.createDiv({ cls: "margincall-list" });
			for (const nb of books) {
				const row = list.createDiv({ cls: "margincall-row" });
				row.createDiv({ cls: "margincall-row-title", text: nb.title });
				row.createDiv({
					cls: "margincall-row-meta",
					text: `카드 ${Object.keys(nb.cards).length}개 · ${nb.lastImport}`,
				});
				row.addEventListener("click", async () => {
					const f = this.app.vault.getAbstractFileByPath(nb.path);
					if (f instanceof TFile) { await this.app.workspace.getLeaf(false).openFile(f); this.close(); }
					else new Notice("노트를 찾을 수 없습니다. 다시 보내면 새로 만들어집니다.");
				});
			}
		}

		contentEl.createEl("p", {
			cls: "margincall-hint",
			text: `저장 폴더: ${this.plugin.conf.folder || "MarginNote"} · 노트에서 %% margincall %% 표시 사이만 자동으로 바뀌고, 그 밖에 쓴 내용은 그대로 남습니다.`,
		});
	}

	onClose() { this.contentEl.empty(); }
}

// Lists existing vault folders while typing the save folder.
class FolderSuggest extends AbstractInputSuggest<TFolder> {
	constructor(app: App, inputEl: HTMLInputElement, private onPick: (path: string) => void) {
		super(app, inputEl);
	}
	getSuggestions(query: string): TFolder[] {
		const q = query.toLowerCase().trim();
		return this.app.vault.getAllLoadedFiles()
			.filter((f): f is TFolder => f instanceof TFolder && !f.isRoot())
			.filter(f => f.path.toLowerCase().includes(q))
			.sort((a, b) => a.path.localeCompare(b.path))
			.slice(0, 100);
	}
	renderSuggestion(folder: TFolder, el: HTMLElement): void { el.setText(folder.path); }
	selectSuggestion(folder: TFolder): void {
		this.setValue(folder.path);
		this.onPick(folder.path);
		this.close();
	}
}

class MarginCallSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: MarginCallPlugin) { super(app, plugin); }
	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("저장 폴더")
			.setDesc("가져온 학습집 노트를 저장할 폴더. 입력하면 기존 폴더 목록이 나타나고, 없는 폴더를 적으면 새로 만듭니다.")
			.addSearch(t => {
				t.setPlaceholder("MarginNote").setValue(this.plugin.conf.folder)
					.onChange(async v => { this.plugin.conf.folder = v.trim(); await this.plugin.saveAll(); });
				new FolderSuggest(this.app, t.inputEl, async (path) => {
					this.plugin.conf.folder = path;
					await this.plugin.saveAll();
				});
			});

		new Setting(containerEl)
			.setName("MarginNote 링크 스킴")
			.setDesc("카드로 돌아가는 링크의 앞부분 (MN4·MN5: marginnote4app, MN3: marginnote3app)")
			.addText(t => t.setValue(this.plugin.conf.urlScheme)
				.onChange(async v => { this.plugin.conf.urlScheme = v.trim(); await this.plugin.saveAll(); }));

		new Setting(containerEl).setName("사용법").setHeading();
		new Setting(containerEl)
			.setDesc("리본의 형광펜 아이콘(MarginCall)을 누르면 사용법과 가져온 학습집 목록이 나옵니다.")
			.addButton(b => b.setButtonText("패널 열기").onClick(() => new MarginCallModal(this.app, this.plugin).open()));
	}
}
