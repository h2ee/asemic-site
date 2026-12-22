# ⇄ (Asemic Exchange)

〈⇄〉의 작품 웹사이트. 한글 자모를 규칙에 따라 아세믹(의미 없는) 글자로 바꿔, 균사체·신호등·소라고둥·민들레 네 수신자의 시각 언어로 그린다.

https://h2ee.github.io/asemic-site/

## 실행

```
npm install
npm run dev      # http://localhost:5174/asemic-site/
npm run build    # dist/
```

- 페이지: `src/site/` (index · concept · design · interaction)
- 수신자 넷과 공통 로직: `src/js/`
- WebGL2가 필요하다. 데스크톱 Chrome 기준.
- `main`에 올리면 GitHub Actions가 빌드해 Pages에 배포한다(`.github/workflows/pages.yml`).
- 작품 개발은 별도 저장소에서 하고, 사이트 부분을 주기적으로 이곳에 옮겨 온다. 이곳만 직접 고치면 다음 통합 때 덮인다.

© 김동희 (Kim Dong Hee)
