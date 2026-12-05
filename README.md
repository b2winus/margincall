# MarginCall

MarginNote 학습집의 하이라이트·메모를 Obsidian 노트로 가져옵니다. **Mac과 iPad 모두 지원**합니다.

Import MarginNote highlights and notes into Obsidian (Mac & iPad).

> ⚠️ v0.0.x는 시제품입니다. 동작 확인 중이에요.

## 작동 방식
```
MarginNote (애드온)  ──obsidian://margincall──▶  Obsidian (플러그인)
 학습집의 카드를 모아 압축                         받은 카드를 학습집 노트로 저장
```
- **보내는 쪽**: MarginNote 애드온 `MarginCall.mnaddon`이 카드의 발췌, 메모, 색상, 페이지, 문서 이름을 모아 Obsidian 링크로 보냅니다.
- **받는 쪽**: Obsidian 플러그인이 학습집 하나당 노트 하나를 만들고 내용을 갱신합니다.
- 데이터가 너무 크면 클립보드를 거쳐서 보냅니다.
- 따로 서버나 계정을 쓰지 않고, 같은 기기 안에서만 데이터가 오갑니다.

## 설치
1. [Releases](https://github.com/b2winus/margincall/releases)에서 최신 파일을 받습니다.
2. **MarginNote 애드온**: `MarginCall.mnaddon`을 엽니다.
   - Mac: 파일을 더블클릭하거나 MarginNote 창에 끌어다 놓습니다.
   - iPad: 파일 앱에서 파일을 탭하고 MarginNote로 엽니다.
   - 설치가 끝나면 학습집 안의 애드온(확장) 목록에서 MarginCall을 켭니다.
3. **Obsidian 플러그인**: [BRAT](https://github.com/TfTHacker/obsidian42-brat)에 `b2winus/margincall`을 추가합니다. 직접 설치하려면 `main.js`, `manifest.json`, `styles.css`를 `<vault>/.obsidian/plugins/margincall/`에 복사합니다.

## 사용법
### MarginNote에서 (보내기)
1. 학습집을 엽니다.
2. 애드온(확장) 막대에서 **MarginCall 아이콘**을 누릅니다.
3. 무엇을 보낼지 고릅니다.
   - **학습집 전체 보내기**: Obsidian 노트를 지금 학습집 내용과 똑같이 맞춥니다. MN에서 지운 카드는 노트에서도 빠집니다.
   - **선택한 카드만 보내기**: 마인드맵에서 고른 카드와 그 하위 카드만 노트에 추가하거나 갱신합니다. 나머지 카드는 그대로 둡니다.
4. Obsidian이 자동으로 열리면서 노트가 저장됩니다. 화면에 "새 카드 N개 · 갱신 N개"가 표시됩니다.

### Obsidian에서 (받기·관리)
- **리본의 형광펜 아이콘(MarginCall)**: 사용법, MarginNote 열기 버튼, 클립보드 가져오기 버튼, 가져온 학습집 목록이 있는 패널이 열립니다. 목록에서 학습집을 누르면 해당 노트로 갑니다.
- **명령 팔레트**: `MarginCall: 패널 열기`, `MarginCall: 클립보드에서 가져오기`, `MarginCall: MarginNote 열기`
- **설정**: 저장 폴더를 고를 수 있고, 입력하면 기존 폴더 목록이 나타납니다. MarginNote 링크 형식도 여기서 바꿉니다.

### 노트 모양
- 문서별로 `## 문서 제목` 아래에 카드가 페이지 순으로 놓입니다.
- 카드마다 MarginNote 색상과 같은 색 박스로 표시되고, 메모와 **MarginNote에서 열기** 링크가 붙습니다.
- `%% margincall:start %%`와 `%% margincall:end %%` 사이만 자동으로 바뀝니다. 그 위나 아래에 직접 쓴 내용은 그대로 남습니다.

### 자동으로 넘어가지 않을 때
리본의 MarginCall 버튼을 누르고 **클립보드에서 가져오기**를 누르세요.

## 개발
```bash
npm install
npm run build        # Obsidian plugin → main.js
npm run build:addon  # MarginNote add-on → dist/MarginCall.mnaddon
```
`manifest.json`의 버전을 올려 `main`에 푸시하면 GitHub Actions가 릴리스를 자동으로 만듭니다.

## 아직 지원하지 않는 것
이미지 발췌, 마인드맵 계층 표시, 자동 동기화

---
Author: Paul Hong · MIT License
