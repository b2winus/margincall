import {
	AbstractInputSuggest, App, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder, normalizePath,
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
	app: string;            // e.g. "MarginNote 4"
	notebook: { id: string; title: string };
	docs: Record<string, { title: string }>;
	notes: MNNote[];
}

interface MarginCallSettings {
	folder: string;
	urlScheme: string;
}
const DEFAULT_SETTINGS: MarginCallSettings = {
	folder: "MarginNote",
	urlScheme: "marginnote4app",
};

const START = "%% margincall:start %%";
const END = "%% margincall:end %%";

// MarginNote colorIndex (0–15) → callout suffix. Verify against MN palette in phase 1.
const COLORS = [
	"light-yellow", "light-green", "light-blue", "light-red",
	"yellow", "green", "blue", "red",
	"orange", "dark-green", "dark-blue", "dark-red",
	"white", "light-gray", "dark-gray", "purple",
];

export default class MarginCallPlugin extends Plugin {
	settings: MarginCallSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new MarginCallSettingTab(this.app, this));

		// obsidian://margincall?d=<lz-compressed JSON>   or   ?clipboard=1
		this.registerObsidianProtocolHandler("margincall", async (params) => {
			try {
				if (params.d) {
					await this.importPayload(this.decode(params.d));
				} else if (params.clipboard) {
					await this.importFromClipboard();
				} else {
					new Notice("MarginCall: 받은 데이터가 없습니다.");
				}
			} catch (e) {
				console.error("MarginCall", e);
				new Notice(`MarginCall 가져오기 실패: ${(e as Error).message}`, 8000);
			}
		});

		this.addCommand({
			id: "import-from-clipboard",
			name: "클립보드에서 MarginNote 데이터 가져오기",
			callback: () => this.importFromClipboard().catch((e) => {
				console.error("MarginCall", e);
				new Notice(`MarginCall 가져오기 실패: ${(e as Error).message}`, 8000);
			}),
		});
	}

	// Accepts raw JSON or an LZ-string (URI-safe) compressed payload.
	decode(raw: string): MNPayload {
		const s = raw.trim();
		let json = s.startsWith("{") ? s : LZString.decompressFromEncodedURIComponent(s);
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
			new Notice("클립보드를 읽지 못했습니다. 명령 팔레트에서 'MarginCall: 클립보드에서 가져오기'를 실행해 주세요.", 8000);
			return;
		}
		await this.importPayload(this.decode(text));
	}

	async importPayload(p: MNPayload) {
		const folder = normalizePath(this.settings.folder || "MarginNote");
		await this.ensureFolder(folder);

		const block = this.render(p);
		let file = this.findNoteForNotebook(folder, p.notebook.id);

		if (file) {
			const content = await this.app.vault.read(file);
			const s = content.indexOf(START), e = content.indexOf(END);
			const next = (s >= 0 && e > s)
				? content.slice(0, s) + block + content.slice(e + END.length)
				: content.trimEnd() + "\n\n" + block + "\n";
			await this.app.vault.modify(file, next);
		} else {
			const base = sanitize(p.notebook.title || p.notebook.id) || "MarginNote";
			let path = normalizePath(`${folder}/${base}.md`);
			let i = 2;
			while (this.app.vault.getAbstractFileByPath(path)) path = normalizePath(`${folder}/${base} ${i++}.md`);
			file = await this.app.vault.create(path, block + "\n");
		}

		await this.app.fileManager.processFrontMatter(file, (fm) => {
			fm["mn-notebook-id"] = p.notebook.id;
			fm["mn-notebook"] = p.notebook.title;
			fm["mn-source"] = p.app || "MarginNote";
			fm["mn-cards"] = p.notes.length;
			fm["mn-imported"] = window.moment().format("YYYY-MM-DD HH:mm");
		});

		await this.app.workspace.getLeaf(false).openFile(file);
		new Notice(`MarginCall: '${p.notebook.title}'에서 카드 ${p.notes.length}개를 가져왔습니다.`);
	}

	findNoteForNotebook(folder: string, id: string): TFile | null {
		for (const f of this.app.vault.getMarkdownFiles()) {
			if (!f.path.startsWith(folder + "/")) continue;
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

	render(p: MNPayload): string {
		const scheme = this.settings.urlScheme || "marginnote4app";
		const groups = new Map<string, MNNote[]>();
		for (const n of p.notes) {
			if (!n.excerpt && !n.title && !n.hasImage && !(n.comments || []).some(c => c.text)) continue;
			const k = n.docMd5 || "";
			if (!groups.has(k)) groups.set(k, []);
			groups.get(k)!.push(n);
		}

		const out: string[] = [START];
		for (const [md5, notes] of groups) {
			notes.sort((a, b) => (a.page || 0) - (b.page || 0) || String(a.created).localeCompare(String(b.created)));
			const docTitle = (md5 && p.docs[md5]?.title) || (md5 ? "문서" : "문서 없는 카드");
			out.push("", `## ${docTitle}`, "");
			for (const n of notes) {
				const color = COLORS[n.color] ?? "yellow";
				const head = [n.page ? `p.${n.page}` : "", n.title ? n.title : ""].filter(Boolean).join(" · ");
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

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}
	async saveSettings() { await this.saveData(this.settings); }
}

function sanitize(name: string): string {
	return name.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

// Lists existing vault folders while typing the save folder.
class FolderSuggest extends AbstractInputSuggest<TFolder> {
	constructor(app: App, private inputEl: HTMLInputElement, private onPick: (path: string) => void) {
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
	renderSuggestion(folder: TFolder, el: HTMLElement): void {
		el.setText(folder.path);
	}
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
				t.setPlaceholder("MarginNote").setValue(this.plugin.settings.folder)
					.onChange(async v => { this.plugin.settings.folder = v.trim(); await this.plugin.saveSettings(); });
				new FolderSuggest(this.app, t.inputEl, async (path) => {
					this.plugin.settings.folder = path;
					await this.plugin.saveSettings();
				});
			});
		new Setting(containerEl)
			.setName("MarginNote 링크 스킴")
			.setDesc("카드로 돌아가는 링크의 앞부분 (MN4·MN5: marginnote4app, MN3: marginnote3app)")
			.addText(t => t.setValue(this.plugin.settings.urlScheme)
				.onChange(async v => { this.plugin.settings.urlScheme = v.trim(); await this.plugin.saveSettings(); }));
	}
}
