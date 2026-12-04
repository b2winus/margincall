// MarginCall — MarginNote add-on (prototype v0.0.1)
// Sends the current study set's cards to Obsidian via obsidian://margincall
// (LZString is concatenated above this file at build time.)

// Above this many URL characters, fall back to the clipboard. Tune after iPad tests.
var MARGINCALL_URL_LIMIT = 200000;

JSB.newAddon = function (mainPath) {
  function app() { return Application.sharedInstance(); }
  function hud(self, msg, sec) {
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

  function collect(topicId) {
    var db = Database.sharedInstance();
    var topic = db.getNotebookById(topicId);
    if (!topic) return null;
    var notes = topic.notes || [];
    var docs = {};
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
    return {
      v: 1,
      app: "MarginNote",
      notebook: { id: str(topicId), title: str(topic.title) },
      docs: docs,
      notes: list
    };
  }

  function openURL(u) {
    app().openURL(NSURL.URLWithString(u));
  }

  function copyToClipboard(text) {
    var pb = UIPasteboard.generalPasteboard();
    try { pb.string = text; } catch (e) { pb.setString(text); }
  }

  return JSB.defineClass("MarginCall : JSExtension", {
    // ----- instance methods -----
    sceneWillConnect: function () { self.topicId = null; },
    notebookWillOpen: function (topicid) { self.topicId = topicid; },
    notebookWillClose: function (topicid) { self.topicId = null; },

    queryAddonCommandStatus: function () {
      if (!app().studyController(self.window)) return null;
      return { image: "logo.png", object: self, selector: "sendToObsidian:", checked: false };
    },

    sendToObsidian: function (sender) {
      try {
        var topicId = self.topicId;
        if (!topicId) {
          var sc = app().studyController(self.window);
          topicId = sc && sc.notebookController ? sc.notebookController.notebookId : null;
        }
        if (!topicId) { hud(self, "MarginCall: 열린 학습집이 없습니다", 2); return; }

        var payload = collect(topicId);
        if (!payload) { hud(self, "MarginCall: 학습집을 읽지 못했습니다", 2); return; }

        var json = JSON.stringify(payload);
        var packed = encodeURIComponent(LZString.compressToEncodedURIComponent(json));
        var url = "obsidian://margincall?d=" + packed;

        if (url.length <= MARGINCALL_URL_LIMIT) {
          hud(self, "MarginCall: 카드 " + payload.notes.length + "개 전송 (" + url.length + "자)", 2);
          openURL(url);
        } else {
          copyToClipboard(json);
          hud(self, "MarginCall: 데이터가 커서 클립보드로 보냅니다 (" + url.length + "자)", 3);
          openURL("obsidian://margincall?clipboard=1");
        }
      } catch (e) {
        hud(self, "MarginCall 오류: " + e, 4);
      }
    }
  }, {
    // ----- class methods -----
    addonDidConnect: function () {},
    addonWillDisconnect: function () {}
  });
};
