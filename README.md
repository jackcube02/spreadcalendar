# spreadCalendar

[스프레드서울 공유 캘린더 열기](https://spreadcalendar-seoul.sp1473079.chatgpt.site/)

## 로그인과 가입

[로그인 화면 미리보기](https://spreadcalendar-seoul.sp1473079.chatgpt.site/?login=1)

- 기존 관리자는 [기존 계정으로 접속](https://spreadcalendar-seoul.sp1473079.chatgpt.site/signin-with-chatgpt?return_to=%2F)한 뒤 상단 내 아이콘에서 **아이디 · 비밀번호 설정**을 한 번 진행합니다. 기존 일정과 관리자 권한이 유지됩니다. 연결 후에는 새 아이디와 비밀번호로 로그인합니다.
- 관리자는 내 아이콘 → **참여자 관리** → **초대 링크 생성**에서 직원마다 링크를 하나씩 만들어 개별 전달합니다. 48시간 안에 먼저 가입한 한 사람만 사용할 수 있습니다. 링크가 유출되면 즉시 초대를 취소하세요. 이전 이메일 초대는 새로 발급해야 합니다.
- 가입 시 아이디는 영문, 숫자, 점, 밑줄, 하이픈으로 3~32자, 비밀번호는 10~128자로 설정합니다. 같은 브라우저에서는 최대 90일간 로그인이 유지됩니다. 공용 기기에서는 로그아웃하세요.
- 참여자 삭제 시 접근과 기존 세션이 차단되고 작성했던 일정과 댓글은 유지됩니다. 비밀번호를 변경하면 다른 기기에서 다시 로그인해야 합니다.

## 화면 설정

- 상단 참여자 필터에서 전체, 내 일정만 또는 여러 명을 선택합니다. 선택한 사람의 일정만 달력과 목록에 표시되고 하단 집계도 바뀝니다. 이 선택은 브라우저에 계정별로 저장됩니다. 모든 참여자가 공유 일정을 볼 수 있습니다.
- 내 아이콘에서 닉네임을 변경하거나 사진을 올리고 이모지 또는 기호 한 개를 직접 입력할 수 있습니다. 글리프 표시는 기기에서 지원하는 서체에 따라 다릅니다.
- 일정 색은 기본 팔레트, 색상 선택기 또는 R·G·B 각 0~255 값으로 지정합니다.

## 내 메모

- 오른쪽 검은 탭으로 메모를 펼치거나 접습니다. 계정별로 자동 저장하며 서버는 로그인한 본인의 메모만 반환합니다. 다른 창에서 먼저 수정한 메모는 덮어쓰지 않습니다.
- −와 +로 메모 전체 글자 크기를 12~30px 사이로 조정합니다. 선택한 글자에 U 버튼이나 Ctrl/⌘ + U로 밑줄을 적용합니다.
- 글을 선택하고 **일정 추가**를 누르면 첫 줄이 제목, 다음 줄부터 일정 메모로 들어갑니다. 원문은 그대로 남고 새 일정을 저장하면 해당 일정과 일정 메모가 팀에 공유됩니다.

## 일정과 댓글

- 달력은 일요일부터 토요일까지 7열입니다. 막대의 시작이나 끝을 끌어 기간을 조정합니다. 주를 넘는 일정은 실제 시작일과 종료일 쪽 끝에서 변경합니다.
- 막대를 우클릭하면 해당 날짜에 일정을 추가하거나 내 일정을 삭제할 수 있습니다. 삭제 직후 실행 취소로 복구할 수 있습니다.

- 날짜를 누르거나 여러 날짜를 드래그해 일정을 만듭니다. 시작일을 고르면 종료일을 바로 선택할 수 있습니다.
- 본인 일정의 막대를 옮기면 기간을 유지하며 날짜가 바뀝니다. 막대에 키보드 초점을 맞추고 Shift와 좌우 방향키를 함께 눌러도 됩니다.
- 다른 직원의 일정에는 댓글을 달 수 있습니다. 일정 작성자에게 새 댓글 알림이 표시됩니다. 상단 종 모양 버튼에서 댓글을 읽고 일정으로 이동할 수 있습니다.
- 일정 작성자는 제목, 기간, 색상, 메모, 완료 상태를 수정할 수 있습니다. 일정, 메모, 댓글은 모든 참여자에게 보입니다.
- Ctrl 또는 ⌘와 Z로 실행을 취소합니다. Shift를 함께 누르면 다시 실행합니다. 계정 메뉴에도 두 버튼이 있습니다. 변경 이력은 사용자별 최근 100건입니다.
- 화살표, 마우스 휠, 트랙패드, 휴대폰 세로 스와이프로 월을 이동합니다. 화면이 짧으면 맨 위나 아래에서 한 번 더 스크롤합니다.

## 운영

공개된 로그인 화면과 별도로 일정 및 참여자 API에서 매번 유효한 세션과 참여 상태를 확인합니다. 비밀번호는 개별 솔트와 scrypt로 처리합니다. 세션과 일회용 링크의 토큰은 해시로만 저장합니다. 공유 일정의 변경은 약 1.8초마다 확인합니다.

현재 서비스는 Sites에서 운영합니다. GitHub는 소스 저장소입니다. 정적 GitHub Pages만으로는 서버 인증과 공유 DB를 실행할 수 없습니다. GitHub에 푸시해도 기존 서비스가 자동 배포되지는 않습니다. index.html을 직접 열면 기존 서비스로 이동합니다.

## 로컬 실행

Node.js 24 기준입니다. 빈 로컬 DB에서 아래 순서로 실행합니다. CALENDAR_SETUP은 32바이트 난수를 64자리 소문자 16진수로 생성해 사용합니다. 비밀값과 로컬 DB는 커밋하지 않습니다.

```sh
npm run install:ci
npm run build
for sql in drizzle/*.sql; do
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file "$sql" || exit 1
done
export CALENDAR_SETUP="$(openssl rand -hex 32)"
npm run start -- --port 8727 --var "CALENDAR_SETUP:$CALENDAR_SETUP"
```

접속 주소는 `http://localhost:8727/?setup=1#setup=생성한값`입니다. 관리자 등록은 참여자가 없는 DB에서만 됩니다. 등록 후에는 설정값 없이 서버를 다시 시작합니다. 기존 로컬 DB에서는 새 SQL만 순서대로 적용합니다.

## 별도 Cloudflare Workers 배포

기존 서비스와 독립된 새 인스턴스가 필요한 경우에만 진행합니다. 별도 DB에 기존 데이터가 복사되지 않습니다. Sites의 신뢰된 인증 헤더를 사용하는 CALENDAR_ADMIN은 독립 배포에서 지정하면 안 됩니다.

1. Wrangler로 로그인하고 spreadcalendar라는 D1 데이터베이스를 생성합니다. 해당 UUID를 CALENDAR_D1_ID 환경 변수에 지정합니다.
2. 의존성을 설치하고 아래 명령으로 빌드, 스키마 적용, 배포를 진행합니다. 처음에만 CALENDAR_SETUP을 위 형식으로 생성해 Wrangler 프롬프트에 입력합니다.

```sh
npm run build
node scripts/standalone.mjs
npx wrangler d1 migrations apply DB --remote --config dist/server/standalone.json
npx wrangler deploy --config dist/server/standalone.json
npx wrangler secret put CALENDAR_SETUP --config dist/server/standalone.json
```

3. HTTPS 주소에 `/?setup=1#setup=생성한값`을 붙여 첫 관리자를 등록하고 `npx wrangler secret delete CALENDAR_SETUP --config dist/server/standalone.json`으로 초기 설정값을 삭제합니다.

서버 API는 app/api에, 화면은 app/Gate.tsx, index.html, calendar.js, calendar.css에 있습니다. 한글 폰트는 public/font에 있습니다. 스키마 변경 후 npm run db:generate로 새 마이그레이션을 생성하고 기존 SQL은 유지합니다.
