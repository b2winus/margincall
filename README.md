# MarginCall

MarginNote 학습집의 하이라이트·메모를 Obsidian 노트로 가져옵니다. **Mac과 iPad 모두 지원**합니다.

Import highlights, notes and study sets from MarginNote 4/5 into Obsidian — on desktop and iPad.

> ⚠️ v0.0.x는 시제품입니다. 동작 확인 중이에요.

## 구성
MarginCall은 두 부분이 짝으로 작동합니다.

| 부분 | 역할 |
|---|---|
| **MarginNote 애드온** (`MarginCall.mnaddon`) | 열린 학습집의 카드(발췌, 메모, 색상, 페이지, 문서)를 모아 Obsidian으로 보냄 |
| **Obsidian 플러그인** (`margincall`) | 받은 데이터를 학습집별 노트로 만들거나 갱신 |

전달은 `obsidian://margincall` 링크로 이뤄집니다. 데이터가 너무 크면 클립보드를 거칩니다.

## 설치
1. [Releases](https://github.com/b2winus/margincall/releases)에서 최신 파일을 받습니다.
2. **애드온**: `MarginCall.mnaddon`을 MarginNote에서 엽니다. iPad에서는 파일 앱에서 탭한 뒤 MarginNote로 열면 됩니다. 설치한 다음 학습집 안에서 애드온을 켜 주세요.
3. **Obsidian 플러그인**: [BRAT](https://github.com/TfTHacker/obsidian42-brat)에 `b2winus/margincall`을 추가하거나, `main.js`, `manifest.json`, `styles.css`를 `<vault>/.obsidian/plugins/margincall/`에 복사합니다.

## 사용
1. MarginNote에서 학습집을 열고 MarginCall 아이콘을 누릅니다.
2. Obsidian에 `MarginNote/<학습집 이름>.md` 노트가 생기거나 갱신됩니다.
   - 다시 보내면 `%% margincall:start %%`와 `%% margincall:end %%` 사이만 바뀝니다. 그 밖에 직접 쓴 내용은 그대로 남습니다.
   - 각 카드의 **MarginNote에서 열기** 링크를 누르면 원래 카드로 돌아갑니다.
3. 자동으로 넘어가지 않으면 명령 팔레트에서 **클립보드에서 MarginNote 데이터 가져오기**를 실행하세요.

## 개발
```bash
npm install
npm run build        # Obsidian plugin → main.js
npm run build:addon  # MarginNote add-on → dist/MarginCall.mnaddon
```
`manifest.json`의 버전을 올려 `main`에 푸시하면 GitHub Actions가 릴리스를 자동으로 만듭니다.

## 아직 지원하지 않는 것
이미지 발췌, 마인드맵 계층, 학습집 선택 화면, 자동 동기화

---
Author: Paul Hong · MIT License
