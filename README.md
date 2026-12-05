# ✨ AI ON — 생활 속 AI 콘텐츠 이해 도우미

유튜브 영상과 네이버 뉴스 콘텐츠를 보다가 생기는 궁금증을 페이지를 떠나지 않고 AI에게 질문할 수 있도록 돕는 브라우저 확장 프로그램 프로토타입입니다.

## 주요 기능
- 콘텐츠 제목 및 설명 또는 기사 본문 추출
- AI 핵심 분석 및 맞춤형 추천 질문
- 팝업 내부에서 직접 질문하고 후속 대화
- Gemini 응답 스트리밍 및 분석 캐싱

## 현재 개발 상태
수업 리뷰용 프로토타입입니다. 브라우저 팝업 및 서버 연동 코드를 구현했으며, 최신 버전의 실제 API 응답과 브라우저 연결 안정성은 추가 검증 중입니다. 유튜브에서는 현재 영상 제목과 설명을 분석하며 영상 자체나 전체 자막을 분석하지 않습니다.

## 실행 방법

1. 저장소를 다운로드합니다.
2. Node.js 설치 후 터미널에서 server 폴더로 이동합니다.
3. 다음 명령어를 실행합니다.

```sh
npm ci
```

4. server/.env.example 파일을 복사해 server/.env로 저장하고, 본인의 Gemini API 키와 사용 가능한 모델명을 설정합니다. API 키는 GitHub에 올리지 않습니다.
5. 터미널에서 다음 명령어로 서버를 실행합니다.

```sh
node server.js
```

6. Chrome의 chrome://extensions 또는 Whale의 whale://extensions에서 개발자 모드를 활성화하고, 압축해제된 확장 프로그램 로드를 선택해 프로젝트 루트 폴더를 불러옵니다.
7. 유튜브 영상이나 네이버 뉴스 기사 페이지에서 AI ON 팝업을 확인합니다.

서버는 로컬에서 실행되므로 GitHub 링크 자체에서 AI 기능이 바로 구동되지는 않습니다.

## 구조
- manifest.json: 확장 프로그램 설정
- content.js: 콘텐츠 추출 및 팝업 UI
- background.js: 서버 통신
- server/: Node.js 및 Gemini API 연동

## 기술
JavaScript · Chrome Manifest V3 · Node.js · Express · Google Gemini API
