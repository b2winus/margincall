// MarginCall — MarginNote add-on
// Tap the MarginCall icon inside a study set → choose what to send → Obsidian opens and saves it.
// Transport: obsidian://margincall?d=<LZ-compressed JSON>  (large payloads go via the clipboard).
// (LZString is concatenated above this file at build time.)

// Above this many URL characters, fall back to the clipboard. Tune after iPad tests.
var MARGINCALL_URL_LIMIT = 200000;

JSB.newAddon = function (mainPath) {
  function app() { return Application.sharedInstance(); }
  function hud(msg, sec) {
    try { app().showHUD(msg, self.window, sec || 2); } catch (e) {}
  }
  function toISO(d) {
    try { return d ? new Date(d).toISOString() : null; } catch (e) { return null; }
  }
  function str(x) { return x === undefined || x === null ? "" : String(x); }

  function commentsOf(note) {
    var out = [];
    var cs = note.comments || [];
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i] || {};
      var text = str(c.text || c.markdown || "");
      if (!text && c.html) text = str(c.html).replace(/<[^>]+>/g, "");
      out.push({ type: str(c.type), text: text });
    }
    return out;
  }

  function currentTopicId() {
    if (self.topicId) return self.topicId;
    var sc = app().studyController(self.window);
    return sc && sc.notebookController ? sc.notebookController.notebookId : null;
  }

  // Cards selected in the mind map (plus their sub-cards). Falls back to the focused card.
  function selectedNotes() {
    var picked = [];
    try {
      var nc = app().studyController(self.window).notebookController;
      var lst = nc.mindmapView ? nc.mindmapView.selViewLst : null;
      if (lst) for (var i = 0; i < lst.length; i++) {
        var n = lst[i] && lst[i].note ? lst[i].note.note : null;
        if (n) picked.push(n);
      }
      if (!picked.length && nc.focusNote) picked.push(nc.focusNote);
    } catch (e) {}
    var seen = {}, out = [];
    function walk(n) {
      if (!n || seen[n.noteId]) return;
      seen[n.noteId] = true;
      out.push(n);
      var kids = n.childNotes || [];
      for (var k = 0; k < kids.length; k++) walk(kids[k]);
    }
    for (var j = 0; j < picked.length; j++) walk(picked[j]);
    return out;
  }

  function serialize(notes, docs, db) {
    var list = [];
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      if (!n) continue;
      var md5 = str(n.docMd5);
      if (md5 && !docs[md5]) {
        var doc = null;
        try { doc = db.getDocumentById(md5); } catch (e) {}
        docs[md5] = { title: doc ? str(doc.docTitle) : "" };
      }
      var excerpt = str(n.excerptText);
      list.push({
        id: str(n.noteId),
        parentId: n.parentNote ? str(n.parentNote.noteId) : null,
        title: str(n.noteTitle),
        excerpt: excerpt,
        hasImage: !excerpt && !!n.excerptPic,
        comments: commentsOf(n),
        color: typeof n.colorIndex === "number" ? n.colorIndex : 4,
        page: n.startPage || 0,
        docMd5: md5,
        created: toISO(n.createDate),
        modified: toISO(n.modifiedDate)
      });
    }
    return list;
  }

  // mode: "all" (whole study set, replaces what Obsidian has) | "selection" (adds/updates only these)
  function send(mode) {
    var topicId = currentTopicId();
    if (!topicId) { hud("MarginCall: 먼저 학습집을 열어 주세요", 2); return; }
    var db = Database.sharedInstance();
    var topic = db.getNotebookById(topicId);
    if (!topic) { hud("MarginCall: 학습집을 읽지 못했습니다", 2); return; }

    var source = mode === "all" ? (topic.notes || []) : selectedNotes();
    if (!source.length) {
      hud(mode === "all" ? "MarginCall: 이 학습집에 카드가 없습니다" : "MarginCall: 마인드맵에서 카드를 먼저 선택해 주세요", 3);
      return;
    }

    var docs = {};
    var payload = {
      v: 2,
      app: "MarginNote",
      mode: mode,
      notebook: { id: str(topicId), title: str(topic.title) },
      docs: docs,
      notes: serialize(source, docs, db)
    };

    var json = JSON.stringify(payload);
    var url = "obsidian://margincall?d=" + encodeURIComponent(LZString.compressToEncodedURIComponent(json));

    if (url.length <= MARGINCALL_URL_LIMIT) {
      hud("MarginCall: 카드 " + payload.notes.length + "개를 Obsidian으로 보냅니다", 2);
      app().openURL(NSURL.URLWithString(url));
    } else {
      var pb = UIPasteboard.generalPasteboard();
      try { pb.string = json; } catch (e) { pb.setString(json); }
      hud("MarginCall: 데이터가 커서 클립보드로 보냅니다 (카드 " + payload.notes.length + "개)", 3);
      app().openURL(NSURL.URLWithString("obsidian://margincall?clipboard=1"));
    }
  }

  return JSB.defineClass("MarginCall : JSExtension", {
    sceneWillConnect: function () { self.topicId = null; },
    notebookWillOpen: function (topicid) { self.topicId = topicid; },
    notebookWillClose: function (topicid) { self.topicId = null; },

    queryAddonCommandStatus: function () {
      if (!app().studyController(self.window)) return null;
      return { image: "logo.png", object: self, selector: "onTap:", checked: false };
    },

    onTap: function (sender) {
      try {
        UIAlertView.showWithTitleMessageStyleCancelButtonTitleOtherButtonTitlesTapBlock(
          "MarginCall → Obsidian",
          "무엇을 보낼까요?\n\n• 학습집 전체: Obsidian 노트를 이 학습집 내용으로 새로 맞춥니다.\n• 선택한 카드: 마인드맵에서 고른 카드(하위 카드 포함)만 추가·갱신합니다.",
          0, "취소", ["학습집 전체 보내기", "선택한 카드만 보내기"],
          function (alert, buttonIndex) {
            try {
              if (buttonIndex === 1) send("all");
              else if (buttonIndex === 2) send("selection");
            } catch (e) { hud("MarginCall 오류: " + e, 4); }
          });
      } catch (e) {
        // If the alert API is unavailable, fall back to sending the whole study set.
        try { send("all"); } catch (e2) { hud("MarginCall 오류: " + e2, 4); }
      }
    }
  }, {
    addonDidConnect: function () {},
    addonWillDisconnect: function () {}
  });
};
