/* 공부메이트 StudyMate — widget logic */
(() => {
  'use strict';

  /* ─────────────── 상수 · 기본값 ─────────────── */
  const WAGE_DEFAULT = 10320;
  const KEY = 'studymate.v1';
  const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  const ACCENTS = {
    sage:     { name: '세이지', main: '#8FB79B', deep: '#5F8E71' },
    peach:    { name: '복숭아', main: '#E8A98F', deep: '#B0684C' },
    lavender: { name: '라벤더', main: '#A79BD1', deep: '#6E5FA0' },
    sky:      { name: '하늘',   main: '#86AFCB', deep: '#4E7F9F' },
    gold:     { name: '골드',   main: '#D9A441', deep: '#98701F' }
  };
  const BADGE_PRESETS = ['오늘도 화이팅', '기말 D-8', '오늘도 화이팅', '집중 모드', '한 걸음씩', '스스로에게 선물', '조용히 쌓이는 중'];

  /* ─────────────── 오늘의 공부 명언 ───────────────
     하루 경계(studyKey, 기본 오전 7시)마다 결정론적으로 다른 문구가 뜬다.
     날짜 키 → 경과일 × 스텝(서로소) → 인덱스. 같은 날은 새로고침해도 그대로,
     경계 시각이 지나 날짜 키가 바뀌면 곧바로 다음 문구로 넘어간다. */
  const QUOTES = [
    ['집중은 재능이 아니라 훈련이다.', '칼 뉴포트, 『딥 워크』'],
    ['깊은 집중에는 혼자 있는 시간이 필요하다.', '칼 뉴포트'],
    ['얼마나 느린가는 중요하지 않다. 멈추지 않는 것이 중요하다.', '공자'],
    ['배우고 때때로 익히면 또한 기쁘지 않은가.', '공자, 『논어』'],
    ['아는 것을 안다 하고 모르는 것을 모른다 함이 앎이다.', '공자'],
    ['세 사람이 길을 가면 그중 반드시 내 스승이 있다.', '공자'],
    ['천 리 길도 한 걸음부터.', '한국 속담'],
    ['낙숫물이 댓돌을 뚫는다.', '한국 속담'],
    ['열 번 찍어 안 넘어가는 나무 없다.', '한국 속담'],
    ['뿌리 깊은 나무는 바람에 흔들리지 않는다.', '한국 속담'],
    ['시작이 반이다.', '한국 속담'],
    ['우리가 반복하는 행동이 우리 자신이다.', '아리스토텔레스'],
    ['탁월함은 행동이 아니라 습관에서 나온다.', '아리스토텔레스'],
    ['매일 1퍼센트씩 나아지면 1년 뒤엔 37배가 된다.', '제임스 클리어, 『아주 작은 습관의 힘』'],
    ['작은 습관이 쌓여 큰 변화가 된다.', '제임스 클리어'],
    ['우리는 시간이 부족한 게 아니라 많은 시간을 잃고 산다.', '세네카'],
    ['지금 할 수 있는 일에 마음을 두라.', '마르쿠스 아우렐리우스'],
    ['장애물이 오히려 길이 된다.', '마르쿠스 아우렐리우스'],
    ['우리에게 달린 것은 판단과 의지뿐이다.', '에픽테토스'],
    ['나를 있는 그대로 받아들일 때 비로소 변할 수 있다.', '칼 로저스'],
    ['좋은 삶은 완성된 상태가 아니라 흘러가는 과정이다.', '칼 로저스'],
    ['빼앗길 수 없는 단 하나의 자유, 어떤 상황에서도 태도를 고를 권리.', '빅터 프랭클, 『밤과 안개』'],
    ['인생에서 두려워할 것은 없다. 다만 이해하면 될 뿐이다.', '마리 퀴리'],
    ['혼자서는 적게, 함께하면 멀리 간다.', '헬렌 켈러'],
    ['낙관성은 배울 수 있는 기술이다.', '마틴 셀리그만'],
    ['바깥을 보는 사람은 꿈꾸고, 안을 보는 사람은 깨어난다.', '칼 융'],
    ['행동이 감정을 만든다.', '윌리엄 제임스'],
    ['가장 위대한 발견은 태도 하나로 삶을 바꿀 수 있다는 것이다.', '윌리엄 제임스'],
    ['아직 못 했을 뿐이다. \'아직\'이 붙으면 실패가 아니다.', '캐럴 드웩, 『마인드셋』'],
    ['끈기는 재능보다 오래 간다.', '앙헬라 덕워스, 『그릿』'],
    ['하나의 기술을 만 번 연습한 사람을 두려워한다.', '이소룡'],
    ['아는 것이 힘이다.', '프랜시스 베이컨'],
    ['읽기는 완전한 사람을 만든다.', '프랜시스 베이컨'],
    ['인간은 생각하는 갈대다.', '블레즈 파스칼, 『팡세』'],
    ['너 자신을 알라.', '소크라테스'],
    ['검토되지 않은 삶은 살 가치가 없다.', '소크라테스'],
    ['나는 생각한다, 고로 존재한다.', '데카르트'],
    ['천재는 1퍼센트의 영감과 99퍼센트의 노력이다.', '토머스 에디슨'],
    ['실패한 게 아니다. 되지 않는 방법을 발견했을 뿐이다.', '토머스 에디슨'],
    ['상상력은 지식보다 중요하다.', '알베르트 아인슈타인'],
    ['교육은 세상을 바꾸는 가장 강력한 무기다.', '넬슨 만델라'],
    ['성공은 매일 반복한 작은 노력의 합이다.', '로버트 콜리어'],
    ['모든 사람은 자기 운명의 건축가다.', '살루스트'],
    ['가장 어두운 밤도 끝이 있고 해는 뜬다.', '빅토르 위고, 『레 미제라블』'],
    ['네가 할 수 있다고 믿든 없다고 믿든, 네 말이 맞다.', '헨리 포드'],
    ['우리가 두려워해야 할 것은 두려움 그 자체뿐이다.', '프랭클린 루스벨트'],
    ['오늘 할 수 있는 일을 내일로 미루지 마라.', '벤저민 프랭클린'],
    ['하늘은 스스로 돕는 자를 돕는다.', '서양 격언'],
    ['바람이 불지 않으면 노를 저어라.', '라틴 격언'],
    ['서두르지 않되 멈추지도 마라.', '격언'],
    ['한 번에 한 걸음씩 오르면 산도 오른다.', '격언'],
    ['가장 어려운 것은 시작하는 일이다.', '격언'],
    ['꾸준함은 재능을 이기는 유일한 기술이다.', '격언'],
    ['조금 느려도 방향이 맞으면 도착한다.', '격언'],
    ['될 때까지 하는 게 아니라, 하는 동안 되고 있다.', '격언'],
    ['오늘의 한 페이지가 내일의 실력이 된다.', '격언'],
    ['이해하려고 애쓴 시간은 사라지지 않는다.', '격언'],
    ['질문이 있는 공부는 오래 남는다.', '격언'],
    ['모르는 걸 아는 것이 공부의 시작이다.', '격언'],
    ['시험은 나를 평가하지 않는다. 이해를 확인할 뿐이다.', '격언'],
    ['책상에 앉은 10분이 완벽한 계획보다 낫다.', '격언'],
    ['미루는 걱정은 시작하면 줄어든다.', '격언'],
    ['남과 비교하는 순간 공부가 무거워진다.', '격언'],
    ['쉬는 것도 공부의 일부다.', '격언'],
    ['한 번에 다 하지 않아도 된다. 오늘 몫만 하면 된다.', '격언'],
    ['지치면 잠깐 멈추고, 다시 가면 된다.', '격언'],
    ['마음이 급할수록 한 걸음씩.', '격언'],
    ['공부는 나를 지키는 가장 조용한 방법이다.', '격언'],
    ['어제보다 한 문장 더 읽은 사람이 오늘의 나다.', '격언'],
    ['끝까지 앉아 있는 사람이 결국 이긴다.', '격언'],
    ['무언가를 이해하는 순간, 세상이 조금 밝아진다.', '격언'],
    ['잘하고 싶은 마음보다 오늘 한 줄 쓰는 손이 빠르다.', '격언'],
    ['물어보는 용기가 실력을 만든다.', '격언'],
    ['틀린 문제는 나를 가르쳐 주는 선생님이다.', '격언'],
    ['이해가 되는 순간이 공부의 가장 큰 보상이다.', '격언'],
    ['오늘 앉아 있는 그 자체로 이미 절반은 온 것이다.', '격언'],
    ['기록하면 보인다. 보이면 자란다.', '격언'],
    ['하루의 끝에 스스로에게 잘했다고 말해 주세요.', '격언'],
    ['섬세함은 약함이 아니라 더 깊게 느끼는 힘이다.', '일레인 아론'],
    ['스스로에게 친절한 사람이 더 멀리 간다.', '크리스틴 네프'],
    ['지금의 감정은 지나간다. 그 사실만 기억해도 조금 가벼워진다.', '격언'],
    ['타인의 시선보다 자기 목소리에 먼저 귀 기울일 때 자란다.', '격언'],
    ['완벽하지 않아도 괜찮다. 오늘의 나로 충분하다.', '격언'],
    ['아무것도 하지 않은 날보다 한 줄이라도 쓴 날이 남는다.', '격언'],
    ['나는 나를 응원할 수 있는 가장 가까운 사람이다.', '격언'],
    ['기대는 나에게 두고, 결과는 조금 천천히.', '격언'],
    ['지금이 내 인생에서 가장 젊은 때다.', '격언'],
    ['해보지 않고 모른다고 말하기엔 아직 이르다.', '격언'],
    ['배움에 늦은 때는 없다.', '격언'],
    ['읽는 동안 마음이 자란다.', '격언'],
    ['집중이 흐트러지면 다시 돌아오면 된다. 몇 번이든.', '격언'],
    ['해야 할 일을 작게 쪼개면 시작할 수 있다.', '격언'],
    ['한 시간의 집중은 하루의 미루기를 이긴다.', '격언'],
    ['스스로 정한 시간만큼은 온전히 내 것이다.', '격언'],
    ['지금의 노력은 조용히 쌓이고 있다.', '격언'],
    ['끝낸 오늘은 내일의 나에게 주는 선물이다.', '격언'],
    ['가장 좋은 공부법은 어제보다 조금 더 이해하는 것이다.', '격언'],
    ['글을 쓰는 동안 생각이 정리된다.', '격언'],
    ['기록은 나를 믿게 만든다.', '격언'],
    ['옆 사람의 속도가 아니라 내 속도로 간다.', '격언']
  ];
  const QUOTE_STEP = 37; // QUOTES.length 와 서로소 → 하루씩 모든 문구를 중복 없이 돈다

  /* ─────────────── 캐릭터 SVG ─────────────── */
  const LEG = (x) => `<rect class="leg" x="${x}" y="53.5" width="5.4" height="8.4" rx="2.7" fill="currentColor"/>`;

  const CHARACTERS = {
    husky: {
      name: '허스키',
      face: '#F7F9FC',
      svg: `
      <g class="body">
        <path d="M47 46.5c5-1.1 7.4-5 6.7-9.4" fill="none" stroke="#C3CBD6" stroke-width="5.2" stroke-linecap="round"/>
        <rect class="legL" x="25" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#E7EDF4"/>
        <rect class="legR" x="33.6" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#E7EDF4"/>
        <ellipse cx="32" cy="49" rx="12.8" ry="8.6" fill="#F8FAFD" stroke="#E1E6ED" stroke-width="1.2"/>
        <g class="earL">
          <path d="M17.6 22 19.8 6.2c.2-1.3 1.8-1.7 2.7-.8l8.2 7.8z" fill="#A9B6C6"/>
          <path d="M20.3 19.6 21.7 10l5.2 4.9z" fill="#F0C9C9"/>
        </g>
        <g class="earR">
          <path d="M46.4 22 44.2 6.2c-.2-1.3-1.8-1.7-2.7-.8l-8.2 7.8z" fill="#A9B6C6"/>
          <path d="M43.7 19.6 42.3 10l-5.2 4.9z" fill="#F0C9C9"/>
        </g>
        <circle cx="32" cy="30.5" r="16.8" fill="#FCFDFF" stroke="#E1E6ED" stroke-width="1.2"/>
        <path d="M15.4 27.8c1.7-9.4 8.5-13.6 16.6-13.6s14.9 4.2 16.6 13.6c-4.8-4.5-10.2-6.3-16.6-6.3s-11.8 1.8-16.6 6.3z" fill="#AEBBCB"/>
        <ellipse cx="25.2" cy="31.4" rx="2.2" ry="2.7" fill="#3A3A3F"/>
        <ellipse cx="38.8" cy="31.4" rx="2.2" ry="2.7" fill="#3A3A3F"/>
        <circle cx="24.5" cy="30.4" r=".8" fill="#fff"/>
        <circle cx="38.1" cy="30.4" r=".8" fill="#fff"/>
        <ellipse cx="32" cy="38.6" rx="9.2" ry="7" fill="#FFFFFF"/>
        <path d="M29.6 36.7h4.8c.7 0 1.1.6.9 1.2-.5 1.6-2 2.6-3.3 2.6s-2.8-1-3.3-2.6c-.2-.6.2-1.2.9-1.2z" fill="#4C4A4E"/>
        <path d="M32 40.7v1.6M32 42.3c-.9 1.4-2.4 1.6-3.3.5M32 42.3c.9 1.4 2.4 1.6 3.3.5" fill="none" stroke="#8B857E" stroke-width=".9" stroke-linecap="round"/>
        <ellipse cx="19.9" cy="37.7" rx="3.3" ry="2.1" fill="#F6C6C0" opacity=".72"/>
        <ellipse cx="44.1" cy="37.7" rx="3.3" ry="2.1" fill="#F6C6C0" opacity=".72"/>
      </g>`
    },
    rabbit: {
      name: '토끼',
      face: '#FFFDFA',
      svg: `
      <g class="body">
        <g class="earL">
          <ellipse cx="24.4" cy="12.4" rx="4.5" ry="11.6" fill="#FFFDFB" stroke="#EFE6DE" stroke-width="1.2" transform="rotate(-8 24.4 12.4)"/>
          <ellipse cx="24.4" cy="13" rx="2" ry="7.8" fill="#F6CDD2" transform="rotate(-8 24.4 13)"/>
        </g>
        <g class="earR">
          <ellipse cx="39.6" cy="12.4" rx="4.5" ry="11.6" fill="#FFFDFB" stroke="#EFE6DE" stroke-width="1.2" transform="rotate(8 39.6 12.4)"/>
          <ellipse cx="39.6" cy="13" rx="2" ry="7.8" fill="#F6CDD2" transform="rotate(8 39.6 13)"/>
        </g>
        <rect class="legL" x="25" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#F6EEE6"/>
        <rect class="legR" x="33.6" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#F6EEE6"/>
        <ellipse cx="32" cy="49" rx="12.4" ry="8.4" fill="#FFFDFB" stroke="#EFE6DE" stroke-width="1.2"/>
        <circle cx="32" cy="31" r="16.8" fill="#FFFDFB" stroke="#EFE6DE" stroke-width="1.2"/>
        <ellipse cx="25.2" cy="31.8" rx="2.2" ry="2.7" fill="#4A423C"/>
        <ellipse cx="38.8" cy="31.8" rx="2.2" ry="2.7" fill="#4A423C"/>
        <circle cx="24.5" cy="30.8" r=".8" fill="#fff"/>
        <circle cx="38.1" cy="30.8" r=".8" fill="#fff"/>
        <path d="M30.9 37.4h2.2c.5 0 .8.5.6.9-.4.9-1.1 1.4-1.7 1.4s-1.3-.5-1.7-1.4c-.2-.4.1-.9.6-.9z" fill="#E79B9B"/>
        <path d="M32 39.7v1.2M32 40.9c-.9 1.3-2.3 1.4-3.1.4M32 40.9c.9 1.3 2.3 1.4 3.1.4" fill="none" stroke="#A08A7C" stroke-width=".9" stroke-linecap="round"/>
        <ellipse cx="19.6" cy="37.4" rx="3.4" ry="2.2" fill="#F8C7C6" opacity=".8"/>
        <ellipse cx="44.4" cy="37.4" rx="3.4" ry="2.2" fill="#F8C7C6" opacity=".8"/>
      </g>`
    },
    cat: {
      name: '고양이',
      face: '#F6DFC9',
      svg: `
      <g class="body">
        <path d="M46.6 45.4c4.6-1 7-4.6 6.6-8.6" fill="none" stroke="#E3C3A5" stroke-width="4.6" stroke-linecap="round"/>
        <rect class="legL" x="25" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#EDD3B9"/>
        <rect class="legR" x="33.6" y="52.5" width="5.2" height="8.6" rx="2.6" fill="#EDD3B9"/>
        <ellipse cx="32" cy="49" rx="12.6" ry="8.5" fill="#F8E3CE" stroke="#EBD2B8" stroke-width="1.2"/>
        <g class="earL">
          <path d="M16.6 25.4 17.4 8.6c.1-1.4 1.7-2 2.8-1l9 8.4z" fill="#F3D6B9"/>
          <path d="M19.4 22.6l.6-9.4 5.4 5z" fill="#F0BDBD"/>
        </g>
        <g class="earR">
          <path d="M47.4 25.4 46.6 8.6c-.1-1.4-1.7-2-2.8-1l-9 8.4z" fill="#F3D6B9"/>
          <path d="M44.6 22.6l-.6-9.4-5.4 5z" fill="#F0BDBD"/>
        </g>
        <circle cx="32" cy="31.4" r="16.6" fill="#FAE8D6" stroke="#EBD2B8" stroke-width="1.2"/>
        <path d="M27.4 17.6c1 2.2 1.4 4.4 1.2 6.6M32 16.8c.4 2.4.4 4.8 0 7M36.6 17.6c-1 2.2-1.4 4.4-1.2 6.6" fill="none" stroke="#E3C09C" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M22.6 31.4c1.2-1.6 3.2-1.6 4.4 0M37 31.4c1.2-1.6 3.2-1.6 4.4 0" fill="none" stroke="#4A423C" stroke-width="1.9" stroke-linecap="round"/>
        <path d="M30.7 37.6h2.6c.5 0 .8.5.6 1-.4 1-1.2 1.5-1.9 1.5s-1.5-.5-1.9-1.5c-.2-.5.1-1 .6-1z" fill="#E08E8E"/>
        <path d="M32 40.1v1M32 41.1c-.8 1.1-2 1.2-2.8.3M32 41.1c.8 1.1 2 1.2 2.8.3" fill="none" stroke="#A0846C" stroke-width=".85" stroke-linecap="round"/>
        <path d="M15.6 35.4 9.6 34.2M15.8 38.2 9.6 38.8M48.4 35.4l6-1.2M48.2 38.2l6.2.6" stroke="#DCC0A0" stroke-width="1" stroke-linecap="round"/>
        <ellipse cx="19.4" cy="37.6" rx="3.2" ry="2" fill="#F3B9AE" opacity=".6"/>
        <ellipse cx="44.6" cy="37.6" rx="3.2" ry="2" fill="#F3B9AE" opacity=".6"/>
      </g>`
    },
    chick: {
      name: '병아리',
      face: '#FBE08A',
      svg: `
      <g class="body">
        <path d="M31 6.4c1.4-2.2 4.4-2 5.4-.2" fill="none" stroke="#EFC96A" stroke-width="2.2" stroke-linecap="round"/>
        <rect class="legL" x="26.4" y="53" width="3.4" height="7.6" rx="1.7" fill="#E9A85C"/>
        <rect class="legR" x="34.2" y="53" width="3.4" height="7.6" rx="1.7" fill="#E9A85C"/>
        <ellipse cx="32" cy="48.6" rx="13" ry="9" fill="#FCE48F" stroke="#F0CE72" stroke-width="1.2"/>
        <circle cx="32" cy="31.6" r="17" fill="#FDE998" stroke="#F0CE72" stroke-width="1.2"/>
        <ellipse cx="25" cy="31.6" rx="2.2" ry="2.8" fill="#4A423C"/>
        <ellipse cx="39" cy="31.6" rx="2.2" ry="2.8" fill="#4A423C"/>
        <circle cx="24.3" cy="30.6" r=".85" fill="#fff"/>
        <circle cx="38.3" cy="30.6" r=".85" fill="#fff"/>
        <path d="M28.6 37.4h6.8c.9 0 1.4.9.9 1.6L32 43.4l-4.3-4.4c-.5-.7 0-1.6.9-1.6z" fill="#F0A64E"/>
        <ellipse cx="19.4" cy="37.8" rx="3.4" ry="2.2" fill="#F5B49A" opacity=".65"/>
        <ellipse cx="44.6" cy="37.8" rx="3.4" ry="2.2" fill="#F5B49A" opacity=".65"/>
        <path d="M17.4 47.4c-2.6-.4-4.2-2.2-4-4.4M46.6 47.4c2.6-.4 4.2-2.2 4-4.4" fill="none" stroke="#EFCB6F" stroke-width="2.4" stroke-linecap="round"/>
      </g>`
    },
    bear: {
      name: '곰',
      face: '#D9B18A',
      svg: `
      <g class="body">
        <rect class="legL" x="24.6" y="52.5" width="5.6" height="8.6" rx="2.8" fill="#C79C74"/>
        <rect class="legR" x="33.8" y="52.5" width="5.6" height="8.6" rx="2.8" fill="#C79C74"/>
        <ellipse cx="32" cy="49" rx="13" ry="8.6" fill="#D7AC83" stroke="#C79C74" stroke-width="1.2"/>
        <g class="earL"><circle cx="19.4" cy="18.6" r="7" fill="#D7AC83" stroke="#C79C74" stroke-width="1.2"/><circle cx="19.4" cy="18.6" r="3.4" fill="#EBCBB0"/></g>
        <g class="earR"><circle cx="44.6" cy="18.6" r="7" fill="#D7AC83" stroke="#C79C74" stroke-width="1.2"/><circle cx="44.6" cy="18.6" r="3.4" fill="#EBCBB0"/></g>
        <circle cx="32" cy="31.6" r="17" fill="#DEB68F" stroke="#C79C74" stroke-width="1.2"/>
        <ellipse cx="25.2" cy="30.6" rx="2.1" ry="2.6" fill="#3F3934"/>
        <ellipse cx="38.8" cy="30.6" rx="2.1" ry="2.6" fill="#3F3934"/>
        <circle cx="24.5" cy="29.7" r=".8" fill="#fff"/>
        <circle cx="38.1" cy="29.7" r=".8" fill="#fff"/>
        <ellipse cx="32" cy="38.8" rx="8.6" ry="6.4" fill="#F1DCC6"/>
        <path d="M29.8 36.8h4.4c.5 0 .8.5.7 1-.3 1.2-1.5 2-2.9 2s-2.6-.8-2.9-2c-.1-.5.2-1 .7-1z" fill="#4C4238"/>
        <path d="M32 40.2v1.4M32 41.6c-.8 1.2-2.2 1.3-3 .3M32 41.6c.8 1.2 2.2 1.3 3 .3" fill="none" stroke="#9B8570" stroke-width=".85" stroke-linecap="round"/>
        <ellipse cx="19.4" cy="37" rx="3.2" ry="2" fill="#EFA79B" opacity=".55"/>
        <ellipse cx="44.6" cy="37" rx="3.2" ry="2" fill="#EFA79B" opacity=".55"/>
      </g>`
    }
  };

  function charMarkup(key) {
    const c = CHARACTERS[key] || CHARACTERS.husky;
    return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${c.svg}</svg>`;
  }

  /* ─────────────── 상태 ─────────────── */
  const DEFAULT = () => ({
    version: 1,
    settings: {
      wage: WAGE_DEFAULT,
      goalHours: 0,   // 0 = 자유 스톳워치
      ddayName: '기말',
      ddayDate: '2026-12-08',
      theme: 'light',
      character: 'husky',
      badge: '오늘도 화이팅',
      accent: 'sage',
      quotePick: null   // { day: 'YYYY-MM-DD', n: 0 } — 그날만 적용되는 ↻ 선택
    },
    days: {},
    total: { seconds: 0, earned: 0 },
    memos: [],
    todos: [],
    goals: [],
    timer: { running: false, lastAt: null }
  });

  let S = DEFAULT();
  let viewY, viewM, selectedKey;
  let currentStudyKey = null;
  let currentCalKey = null;
  let lastSavedAt = 0;
  let lastCalRender = 0;
  let activeTab = 'cal';
  let lastRenderSig = '';

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayKey = () => keyOf(new Date());
  const dayStartHour = () => {
    const h = Number(S.settings.dayStart);
    return Number.isFinite(h) ? Math.min(10, Math.max(0, h)) : 7;
  };
  /* 공부일: 아침 경계 시각 이전이면 전날 몫으로 이어진다 (기본 07:00) */
  function studyKey(at) {
    const d = at ? new Date(at) : new Date();
    if (d.getHours() < dayStartHour()) d.setDate(d.getDate() - 1);
    return keyOf(d);
  }
  /* 가장 최근의 공부일 경계 시각 */
  function lastBoundary(nowMs) {
    const d = new Date(nowMs);
    d.setHours(dayStartHour(), 0, 0, 0);
    if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
    return d.getTime();
  }
  const uid = () => Math.random().toString(36).slice(2, 9);
  const won = (n) => '₩' + Math.round(n || 0).toLocaleString('ko-KR');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function dayOf(key) {
    if (!S.days[key]) S.days[key] = { seconds: 0, earned: 0, memo: '', events: [], firstStart: '' };
    const d = S.days[key];
    d.events = d.events || [];
    d.memo = d.memo || '';
    return d;
  }
  const today = () => dayOf(studyKey());

  function merge(raw) {
    const base = DEFAULT();
    if (!raw || typeof raw !== 'object') return base;
    const s = raw.settings || {};
    base.settings = Object.assign(base.settings, s);
    base.days = raw.days && typeof raw.days === 'object' ? raw.days : {};
    base.total = Object.assign(base.total, raw.total || {});
    base.memos = Array.isArray(raw.memos) ? raw.memos : [];
    base.todos = Array.isArray(raw.todos) ? raw.todos : [];
    base.goals = Array.isArray(raw.goals) ? raw.goals : [];
    base.timer = Object.assign(base.timer, raw.timer || {});
    return base;
  }

  /* ─────────────── 저장 ─────────────── */
  function save(force) {
    const now = Date.now();
    if (!force && now - lastSavedAt < 400) return;
    lastSavedAt = now;
    const json = JSON.stringify(S);
    try { localStorage.setItem(KEY, json); } catch (e) {}
    if (window.studymate && window.studymate.save) {
      try { window.studymate.save(json); } catch (e) {}
    }
  }

  /* ─────────────── 테마 · 꾸미기 ─────────────── */
  function applyTheme() {
    document.documentElement.dataset.theme = S.settings.theme;
    $('themeBtn').textContent = S.settings.theme === 'dark' ? '라이트' : '다크';
    const seg = $('themeSeg');
    if (seg) [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.themeSet === S.settings.theme));
    applyAccent();
  }

  function applyAccent() {
    const a = ACCENTS[S.settings.accent] || ACCENTS.sage;
    const root = document.documentElement.style;
    root.setProperty('--accent', a.main);
    root.setProperty('--accent-deep', S.settings.theme === 'dark' ? a.main : a.deep);
    root.setProperty('--accent-soft', S.settings.theme === 'dark'
      ? `color-mix(in srgb, ${a.main} 22%, transparent)`
      : `color-mix(in srgb, ${a.main} 22%, #FFFFFF)`);
  }

  function applyCharacter() {
    const key = S.settings.character;
    $('walker').innerHTML = charMarkup(key);
    $('miniChar').innerHTML = charMarkup(key);
    if ($('decoPreview')) {
      $('decoPreview').innerHTML = `<div style="width:44px;height:44px">${charMarkup(key)}</div>
        <div class="pv"><b>${escapeHTML(S.settings.badge || '오늘도 화이팅')}</b>
        <span>시급 ${won(S.settings.wage)} · 하루 ${fmtHours(S.settings.goalHours)}</span></div>`;
      const sv = $('decoPreview').querySelector('svg');
      if (sv) { sv.style.width = '44px'; sv.style.height = '44px'; }
    }
  }

  function renderDeco() {
    const list = $('charList');
    list.innerHTML = Object.keys(CHARACTERS).map(k =>
      `<button data-char="${k}" class="${k === S.settings.character ? 'on' : ''}">
        ${charMarkup(k)}<span>${CHARACTERS[k].name}</span></button>`).join('');
    const chips = $('badgeList');
    const all = [...new Set([...BADGE_PRESETS, S.settings.badge].filter(Boolean))];
    chips.innerHTML = all.map(b =>
      `<button data-badge="${escapeAttr(b)}" class="${b === S.settings.badge ? 'on' : ''}">${escapeHTML(b)}</button>`).join('');
    $('badgeCustom').value = BADGE_PRESETS.includes(S.settings.badge) ? '' : S.settings.badge;
    $('colorList').innerHTML = Object.keys(ACCENTS).map(k =>
      `<button data-accent="${k}" class="${k === S.settings.accent ? 'on' : ''}"
        style="background:${ACCENTS[k].main}" title="${ACCENTS[k].name}"></button>`).join('');
    applyCharacter();
  }

  /* ─────────────── 렌더: 히어로 · 머니 ─────────────── */
  function fmtHours(h) {
    return Number.isInteger(h) ? `${h}시간` : `${Math.floor(h)}시간 ${Math.round((h % 1) * 60)}분`;
  }
  function fmtLeft(sec) {
    sec = Math.max(0, sec);
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h > 0) return m ? `${h}시간 ${m}분` : `${h}시간`;
    return `${m}분`;
  }

  function renderHero() {
    const d = today();
    const freeMode = !(S.settings.goalHours > 0);
    const goalSec = freeMode ? 3600 : S.settings.goalHours * 3600;

    let h, m, sec, pct, leftText, pctText, lapBadge = '';

    if (freeMode) {
      const total = d.seconds;
      h = Math.floor(total / 3600);
      m = Math.floor((total % 3600) / 60);
      sec = Math.floor(total % 60);
      const inLap = total % 3600;
      pct = ((inLap === 0 && total > 0) ? 100 : (inLap / 3600) * 100);
      const remain = 3600 - inLap;
      pctText = '1시간까지';
      leftText = fmtLeft(remain) + ' 남음';
      const laps = Math.floor(total / 3600);
      lapBadge = laps > 0 ? `🏅 ×${laps}` : '';
    } else {
      const left = Math.max(0, goalSec - d.seconds);
      h = Math.floor(left / 3600);
      m = Math.floor((left % 3600) / 60);
      sec = Math.floor(left % 60);
      pct = clamp((d.seconds / goalSec) * 100, 0, 100);
      pctText = Math.round(pct) + '%';
      leftText = left <= 0 ? '목표 달성' : fmtLeft(left) + ' 남음';
    }

    $('eyebrow').textContent = freeMode ? '오늘 공부 시간' : '오늘 목표까지';
    $('clock').innerHTML = `<b>${h}</b><i>시간</i><b>${pad(m)}</b><i>분</i><em>${pad(sec)}초</em>`;
    $('goalChip').textContent = S.settings.badge || '오늘도 화이팅';
    $('pctText').textContent = pctText;
    $('leftText').textContent = leftText;
    $('lapBadge').textContent = lapBadge;
    $('lapBadge').style.display = lapBadge ? '' : 'none';
    $('fill').style.width = clamp(pct, 0, 100) + '%';
    $('walker').style.left = (8 + clamp(pct, 0, 100) * 0.84) + '%';

    // 오늘 하루 타임라인
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    $('nowText').textContent = `지금 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    $('dlDot').style.left = (mins / 1440) * 100 + '%';
    $('dlFill').style.width = (mins / 1440) * 100 + '%';
    $('firstStart').textContent = d.firstStart ? `시작 ${d.firstStart}` : '아직 시작 전';

    // 머니
    const earned = d.earned || 0;
    $('earned').innerHTML = `<span class="cur">₩</span>${Math.floor(earned).toLocaleString('ko-KR')}`;
    const earnedPct = freeMode
      ? clamp(((d.seconds % 3600) / 3600) * 100, 0, 100)
      : clamp((earned / (goalSec * S.settings.wage / 3600)) * 100, 0, 999);
    $('earnedPct').textContent = (freeMode && Math.floor(d.seconds / 3600) > 0 && d.seconds % 3600 === 0)
      ? '한 바퀴' : Math.round(earnedPct) + '%';
    const dd = ddayText();
    $('wageLine').textContent = `시급 ${won(S.settings.wage)}` +
      (dd ? ` · ${dd}` : (freeMode ? ' · 자유 공부' : ` · 하루 ${fmtHours(S.settings.goalHours)}`));
    $('totalLine').textContent = `누적 ${won(S.total.earned)}`;
    const g = S.goals[0];
    $('goalLine').textContent = g
      ? `${g.title}까지 ${Math.round(clamp((S.total.earned / Math.max(1, g.amount)) * 100, 0, 100))}%`
      : (freeMode ? `1시간 채우면 ${won(S.settings.wage)}` : `하루 다 채우면 ${won(goalSec * S.settings.wage / 3600)}`);

    // 접힌 미니
    $('miniTime').textContent = `${h}:${pad(m)}`;
    $('miniWon').textContent = won(earned);

    const running = S.timer.running;
    $('playBtn').classList.toggle('running', running);
    $('playIco').textContent = running ? '❚❚' : '▶';
    $('playLabel').textContent = running ? '일시정지' : '시작';
    $('walker').classList.toggle('walking', running);
    $('miniChar').classList.toggle('walking', running);
    $('mini').classList.toggle('running', running);

    const title = `${freeMode ? '공부 ' + h + ':' + pad(m) : pad(h) + ':' + pad(m) + ' 남음'} · ${won(earned)} · 공부메이트`;
    document.title = title;

    renderQuote();
  }

  /* ─────────────── 오늘의 공부 명언 ─────────────── */
  function quoteBaseIndex(key) {
    const p = key.split('-').map(Number);
    const days = Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
    return ((days * QUOTE_STEP) % QUOTES.length + QUOTES.length) % QUOTES.length;
  }

  function quoteIndex(key) {
    const pick = S.settings.quotePick;
    const extra = (pick && pick.day === key && Number.isFinite(pick.n)) ? pick.n : 0;
    return ((quoteBaseIndex(key) + extra) % QUOTES.length + QUOTES.length) % QUOTES.length;
  }

  let lastQuoteSig = '';

  function renderQuote(force) {
    const key = studyKey();
    const idx = quoteIndex(key);
    const q = QUOTES[idx];
    const sig = key + '|' + idx;
    if (!force && sig === lastQuoteSig) return;
    const dayChanged = !!lastQuoteSig && lastQuoteSig.split('|')[0] !== key;
    lastQuoteSig = sig;
    $('quoteText').textContent = q[0];
    $('quoteAuthor').textContent = q[1] ? `— ${q[1]}` : '';
    $('quoteSwitch').textContent = `매일 ${pad(dayStartHour())}:00`;
    if (force || dayChanged) {
      const card = $('quoteCard');
      card.classList.remove('swap');
      void card.offsetWidth; // 애니메이션 다시 재생
      card.classList.add('swap');
    }
  }

  /* ↻ — 그날 하루 안에서만 다른 명언 보기 */
  function nextQuote() {
    const key = studyKey();
    const prev = S.settings.quotePick;
    const n = (prev && prev.day === key ? (Number(prev.n) || 0) : 0) + 1;
    S.settings.quotePick = { day: key, n };
    save(true);
    renderQuote(true);
  }

  function ddayText() {
    const { ddayName, ddayDate } = S.settings;
    if (!ddayDate) return '';
    const t = new Date(ddayDate + 'T00:00:00');
    if (isNaN(t)) return '';
    const n = new Date(); n.setHours(0, 0, 0, 0);
    const diff = Math.round((t - n) / 86400000);
    if (diff === 0) return `${ddayName || 'D-데이'} D-DAY`;
    return `${ddayName || 'D-데이'} ${diff > 0 ? 'D-' + diff : 'D+' + -diff}`;
  }

  /* ─────────────── 타이머 ─────────────── */
  function accrue(dt, key) {
    const d = dayOf(key || todayKey());
    if (!d.firstStart) {
      const n = new Date();
      d.firstStart = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
    }
    const rate = S.settings.wage / 3600;
    d.seconds += dt;
    d.earned = (d.earned || 0) + dt * rate;
    S.total.seconds += dt;
    S.total.earned = (S.total.earned || 0) + dt * rate;
  }

  function setRunning(on) {
    if (on && !S.timer.running) {
      S.timer.running = true;
      S.timer.lastAt = Date.now();
      toast('공부 시작 · 1분에 ' + won(S.settings.wage / 60) + '씩 쌓여요');
    } else if (!on && S.timer.running) {
      S.timer.running = false;
      S.timer.lastAt = null;
      toast('잠깐 쉬는 중 · 여기까지 ' + won(today().earned));
    }
    save(true); renderHero();
  }

  function loop() {
    const nowMs = Date.now();
    const boundary = lastBoundary(nowMs);

    if (S.timer.running) {
      let from = S.timer.lastAt || nowMs;
      let span = (nowMs - from) / 1000;
      if (span > 30) { span = 1; from = nowMs - 1000; } // 창이 잠들었다 깼을 때 과적립 방지

      // 공부일 경계를 걸친 구간: 직전 공부일에 먼저 정산하고 새 공부일로 넘어간다
      if (from < boundary && nowMs >= boundary) {
        const before = Math.max(0, (boundary - from) / 1000);
        accrue(before, studyKey(from));
        S.timer.lastAt = boundary;
        from = boundary;
        rollover();
      }
      const dt = Math.max(0, (nowMs - from) / 1000);
      if (dt > 0) accrue(dt, studyKey());
      S.timer.lastAt = nowMs;
      renderHero();
      if (activeTab === 'cal' && nowMs - lastCalRender > 5000) {
        lastCalRender = nowMs;
        renderCalendar();
      }
      if (nowMs - lastSavedAt > 5000) save(true);
      if (Math.random() < 0.06) spawnCoin();
    } else {
      if (studyKey() !== currentStudyKey) rollover();
      else syncCalendarDate();
    }
    if (todayKey() !== currentCalKey) syncCalendarDate();
  }

  /* 실제 달력 날짜가 바뀌면: D-day·달력 오늘 표시·선택 날짜만 새 날짜로 (공부 시간은 그대로) */
  function syncCalendarDate() {
    const k = todayKey();
    if (k === currentCalKey) return false;
    currentCalKey = k;
    const now = new Date();
    viewY = now.getFullYear();
    viewM = now.getMonth();
    selectedKey = k;
    renderHero();
    renderCalendar();
    return true;
  }

  /* 공부일이 바뀌었을 때(기본 아침 7시): 어제 몫은 그 날짜 칸에 이미 누적돼 있으므로
     확정 표시만 하고, 오늘 화면은 0부터 다시 시작한다. 타이머는 멈추지 않는다. */
  function rollover() {
    const prev = currentStudyKey;
    const key = studyKey();
    if (prev === key) return false;

    const prevDay = prev ? S.days[prev] : null;
    if (prevDay && (prevDay.seconds > 0 || prevDay.earned > 0)) {
      prevDay.closedAt = Date.now();
      prevDay.closed = true;
    }

    currentStudyKey = key;
    if (S.timer.running) S.timer.lastAt = Date.now();

    const now = new Date();
    viewY = now.getFullYear();
    viewM = now.getMonth();
    selectedKey = todayKey();
    currentCalKey = todayKey();

    renderHero();
    renderCalendar();
    save(true);

    if (prev) {
      const hh = pad(dayStartHour());
      toast(`공부일이 바뀌었어요 · 어제 기록 정산 완료 (${hh}:00부터 새로 시작)`);
    }
    return true;
  }

  function spawnCoin() {
    const free = !(S.settings.goalHours > 0);
    const base = free ? 3600 : S.settings.goalHours * 3600;
    const pct = clamp(((today().seconds % base) / base) * 100, 4, 96);
    const el = document.createElement('span');
    el.className = 'coin';
    el.style.left = pct + '%';
    el.textContent = '+' + won(S.settings.wage / 3600 * 6);
    $('track').appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  /* ─────────────── 탭 ─────────────── */
  function switchTab(tab) {
    activeTab = tab;
    lastCalRender = Date.now();
    [...$('tabs').querySelectorAll('button')].forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    ['cal', 'memo', 'todo', 'goal'].forEach(t => $('panel-' + t).classList.toggle('on', t === tab));
    const idx = ['cal', 'memo', 'todo', 'goal'].indexOf(tab);
    $('tabInk').style.left = idx * 25 + '%';
    if (tab === 'cal') renderCalendar();
    if (tab === 'memo') renderMemos();
    if (tab === 'todo') renderTodos();
    if (tab === 'goal') renderGoals();
  }

  /* ─────────────── 캘린더 ─────────────── */
  function renderCalendar() {
    const y = viewY, m = viewM;
    $('calTitle').textContent = `${y}. ${pad(m + 1)}`;
    let sum = 0;
    Object.keys(S.days).forEach(k => {
      const [yy, mm] = k.split('-').map(Number);
      if (yy === y && mm === m + 1) sum += S.days[k].earned || 0;
    });
    $('calSum').textContent = `이번 달 ${won(sum)}`;

    const first = new Date(y, m, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const cells = [];
    const tk = todayKey();

    for (let i = 0; i < startOffset; i++) {
      const day = prevDays - startOffset + 1 + i;
      const d = new Date(y, m - 1, day);
      cells.push({ day, dim: true, key: keyOf(d) });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(y, m, day);
      cells.push({ day, dim: false, key: keyOf(d) });
    }
    while (cells.length % 7 !== 0 || cells.length < 35) cells.push({ day: cells.length, dim: true, blank: true });
    const shown = cells.slice(0, 42);

    $('calGrid').innerHTML = shown.map(c => {
      if (c.blank) return '<span class="cell dim"></span>';
      const rec = S.days[c.key];
      const mins = rec ? Math.floor(rec.seconds / 60) : 0;
      const label = studyLabel(mins);
      const lv = mins >= 240 ? 4 : mins >= 150 ? 3 : mins >= 60 ? 2 : mins >= 1 ? 1 : 0;
      const live = c.key === currentStudyKey && S.timer.running;
      return `<button class="cell ${c.dim ? 'dim' : ''} ${c.key === tk ? 'today' : ''} ${c.key === selectedKey ? 'sel' : ''} ${lv ? 'has lv' + lv : ''}" data-date="${c.key}">
        <span class="num">${c.day}</span>
        <span class="time">${label || (live ? '공부중' : '')}</span>
      </button>`;
    }).join('');

    renderDayDetail();
    const g = S.settings.goalHours;
    if (g > 0) {
      $('calNote').textContent = `하루 ${fmtHours(g)}을 채우면 ${won(g * S.settings.wage)} — 조금만 더!`;
    } else {
      const tk2 = S.days[studyKey()];
      const laps = tk2 ? Math.floor(tk2.seconds / 3600) : 0;
      $('calNote').textContent = laps > 0
        ? `1시간 채우면 ${won(S.settings.wage)} — 오늘 ${laps}바퀴째 공부 중!`
        : `1시간 채우면 ${won(S.settings.wage)} — 첫 바퀴를 채워봐요!`;
    }
  }

  /* 달력 칸에 들어갈 공부 시간 (1시간20분 / 45분) */
  function studyLabel(mins) {
    if (!mins || mins < 1) return '';
    const h = Math.floor(mins / 60), m = mins % 60;
    if (h === 0) return `${m}분`;
    return m ? `${h}시간${m}분` : `${h}시간`;
  }

  function renderDayDetail() {
    const key = selectedKey;
    const d = new Date(key + 'T00:00:00');
    $('ddTitle').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
    const rec = S.days[key] || { seconds: 0, earned: 0, memo: '', events: [] };
    const h = Math.floor(rec.seconds / 3600), mi = Math.floor((rec.seconds % 3600) / 60);
    $('ddStat').textContent = `${h > 0 ? h + '시간 ' : ''}${mi}분 · ${won(rec.earned)}`;
    $('ddEvents').innerHTML = (rec.events || []).map(e =>
      `<span class="ev">${escapeHTML(e.text)}<button data-del-ev="${e.id}">×</button></span>`).join('') ||
      '<span class="ev" style="opacity:.55;border-style:dashed">일정 없음</span>';
    const memo = $('ddMemo');
    if (document.activeElement !== memo) memo.value = rec.memo || '';
  }

  /* ─────────────── 메모 ─────────────── */
  function renderMemos() {
    if (!S.memos.length) {
      $('memoList').innerHTML = '<li class="empty">첫 메모를 남겨보세요 🌱</li>';
      return;
    }
    $('memoList').innerHTML = S.memos.map(m => `
      <li data-memo="${m.id}">
        <span class="txt" contenteditable="true" spellcheck="false">${escapeHTML(m.text)}</span>
        <span class="time">${stamp(m.ts)}</span>
        <button class="del" data-del-memo="${m.id}">×</button>
      </li>`).join('');
  }

  function stamp(ts) {
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /* ─────────────── 할 일 ─────────────── */
  function renderTodos() {
    if (!S.todos.length) {
      $('todoList').innerHTML = '<li class="empty">오늘 할 일을 적어보세요 ✏️</li>';
    } else {
      $('todoList').innerHTML = S.todos.map(t => `
        <li class="${t.done ? 'done' : ''}" data-todo="${t.id}">
          <button class="box" data-toggle-todo="${t.id}">✓</button>
          <span class="txt">${escapeHTML(t.text)}</span>
          <button class="del" data-del-todo="${t.id}">×</button>
        </li>`).join('');
    }
    const left = S.todos.filter(t => !t.done).length;
    $('todoHint').textContent = S.todos.length ? `남은 일 ${left}개 · 완료 ${S.todos.length - left}개` : '남은 일 0개';
  }

  /* ─────────────── 목표 ─────────────── */
  function renderGoals() {
    $('goalTotal').textContent = won(S.total.earned);
    if (!S.goals.length) {
      $('goalList').innerHTML = '<li class="goal" style="text-align:center;color:var(--mute);font-size:9.5px">사고 싶은 것과 목표 금액을 적으면<br>공부한 만큼 채워져요</li>';
      return;
    }
    $('goalList').innerHTML = S.goals.map(g => {
      const pct = clamp((S.total.earned / Math.max(1, g.amount)) * 100, 0, 100);
      const rest = Math.max(0, g.amount - S.total.earned);
      const hoursToGo = rest / S.settings.wage;
      return `<li class="goal">
        <div class="g-top"><span class="g-title">${escapeHTML(g.title)}</span><span class="g-pct">${Math.floor(pct)}%</span></div>
        <div class="g-bar"><i style="width:${pct}%"></i></div>
        <div class="g-foot"><span>${won(Math.min(S.total.earned, g.amount))} / ${won(g.amount)}</span>
        <span>${rest > 0 ? '약 ' + Math.ceil(hoursToGo) + '시간 남음' : '달성 🎉'}</span></div>
        <button class="g-del" data-del-goal="${g.id}">×</button>
      </li>`;
    }).join('');
  }

  /* ─────────────── 설정 ─────────────── */
  function renderSettings() {
    const free = !(S.settings.goalHours > 0);
    $('setGoal').value = free ? 3 : S.settings.goalHours;
    $('goalRow').style.display = free ? 'none' : 'flex';
    $('goalModeHint').textContent = free
      ? '목표 없이 자유롭게 — 1시간마다 트랙 한 바퀴를 채워요.'
      : `하루 ${fmtHours(S.settings.goalHours)}이 목표예요. 다 채우면 ${won(S.settings.goalHours * S.settings.wage)}.`;
    [...$('goalSeg').children].forEach(b => b.classList.toggle('on', b.dataset.goalMode === (free ? 'free' : 'goal')));

    const sel = $('setDayStart');
    if (!sel.options.length) {
      for (let hr = 0; hr <= 10; hr++) {
        const o = document.createElement('option');
        o.value = String(hr);
        o.textContent = hr === 0 ? '자정 (00:00)' : `오전 ${hr}시 (${pad(hr)}:00)`;
        sel.appendChild(o);
      }
    }
    sel.value = String(dayStartHour());
    $('setWage').value = S.settings.wage;
    $('setDdayName').value = S.settings.ddayName || '';
    $('setDdayDate').value = S.settings.ddayDate || '';
    $('wageHint').textContent = (S.settings.wage === WAGE_DEFAULT ? '2026년 최저시급은 10,320원이에요. ' : '')
      + `1시간 공부하면 ${won(S.settings.wage)}이 쌓여요.`;
    $('savePath').textContent = window.studymate
      ? 'PC 앱 저장소(userData)에 자동 저장돼요.'
      : '이 브라우저에 자동 저장돼요.';
  }

  /* ─────────────── 시트 ─────────────── */
  function openSheet(name) {
    ['deco', 'settings', 'guide'].forEach(n => $('sheet-' + n).classList.toggle('open', n === name));
    [...$('menu').querySelectorAll('[data-nav]')].forEach(b => b.classList.toggle('on', b.dataset.nav === name));
    if (name === 'deco') renderDeco();
    if (name === 'settings') renderSettings();
  }
  function closeSheets() {
    ['deco', 'settings', 'guide'].forEach(n => $('sheet-' + n).classList.remove('open'));
    [...$('menu').querySelectorAll('[data-nav]')].forEach(b => b.classList.toggle('on', b.dataset.nav === 'home'));
  }

  /* ─────────────── 유틸 ─────────────── */
  function escapeHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const escapeAttr = escapeHTML;

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
  }

  function download(name, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ─────────────── 이벤트 ─────────────── */
  function bind() {
    $('playBtn').addEventListener('click', () => setRunning(!S.timer.running));
    $('quoteNext').addEventListener('click', nextQuote);
    $('saveBtn').addEventListener('click', () => {
      setRunning(false);
      save(true);
      toast('오늘 기록을 저장했어요 · ' + won(today().earned));
    });

    // 테마
    $('themeBtn').addEventListener('click', () => {
      S.settings.theme = S.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme(); save(true); renderDeco();
    });
    $('themeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-theme-set]');
      if (!b) return;
      S.settings.theme = b.dataset.themeSet;
      applyTheme(); save(true); renderDeco();
    });

    // 접기
    $('foldBtn').addEventListener('click', toggleCollapse);
    $('miniOpen').addEventListener('click', toggleCollapse);

    // 고정
    const pin = async () => {
      if (window.studymate && window.studymate.togglePin) {
        const v = await window.studymate.togglePin();
        S.settings.pin = !!v;
        $('pinBtn').classList.toggle('pinned', !!v);
        $('pinBtn').textContent = v ? '고정됨' : '고정';
        $('pinBtnHome').classList.toggle('on', !!v);
        save(true);
        toast(v ? '항상 위에 고정했어요' : '고정을 풀었어요');
      } else {
        toast('PC 앱에서 ‘항상 위’를 쓸 수 있어요');
      }
    };
    $('pinBtn').addEventListener('click', pin);
    $('pinBtnHome').addEventListener('click', pin);

    // 닫기
    $('closeBtn').addEventListener('click', () => {
      if (window.studymate && window.studymate.hideToTray) window.studymate.hideToTray();
      else toast('PC 앱에서는 트레이로 숨겨져요');
    });

    // 상단 메뉴
    $('menu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]');
      if (!b) return;
      if (b.dataset.nav === 'home') closeSheets();
      else openSheet(b.dataset.nav);
    });
    document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheets));

    // 탭
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) switchTab(b.dataset.tab);
    });

    // 캘린더
    $('calPrev').addEventListener('click', () => {
      viewM--; if (viewM < 0) { viewM = 11; viewY--; }
      renderCalendar();
    });
    $('calNext').addEventListener('click', () => {
      viewM++; if (viewM > 11) { viewM = 0; viewY++; }
      renderCalendar();
    });
    $('calGrid').addEventListener('click', (e) => {
      const c = e.target.closest('[data-date]');
      if (!c) return;
      selectedKey = c.dataset.date;
      const [y, m] = selectedKey.split('-').map(Number);
      viewY = y; viewM = m - 1;
      renderCalendar();
    });
    $('ddAddForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('ddEventInput').value.trim();
      if (!v) return;
      dayOf(selectedKey).events.push({ id: uid(), text: v });
      $('ddEventInput').value = '';
      save(true); renderCalendar();
    });
    $('ddEvents').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-ev]');
      if (!b) return;
      const d = dayOf(selectedKey);
      d.events = d.events.filter(x => x.id !== b.dataset.delEv);
      save(true); renderCalendar();
    });
    $('ddMemo').addEventListener('input', (e) => {
      dayOf(selectedKey).memo = e.target.value;
      save();
    });

    // 메모
    $('memoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('memoInput').value.trim();
      if (!v) return;
      S.memos.unshift({ id: uid(), text: v, ts: Date.now() });
      $('memoInput').value = '';
      save(true); renderMemos();
    });
    $('memoList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-memo]');
      if (!b) return;
      S.memos = S.memos.filter(m => m.id !== b.dataset.delMemo);
      save(true); renderMemos();
    });
    $('memoList').addEventListener('blur', (e) => {
      const li = e.target.closest('[data-memo]');
      if (!li || !e.target.classList.contains('txt')) return;
      const m = S.memos.find(x => x.id === li.dataset.memo);
      if (!m) return;
      const v = e.target.textContent.trim();
      if (!v) { S.memos = S.memos.filter(x => x.id !== m.id); renderMemos(); }
      else m.text = v;
      save(true);
    }, true);

    // 할 일
    $('todoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('todoInput').value.trim();
      if (!v) return;
      S.todos.push({ id: uid(), text: v, done: false, ts: Date.now() });
      $('todoInput').value = '';
      save(true); renderTodos();
    });
    $('todoList').addEventListener('click', (e) => {
      const tog = e.target.closest('[data-toggle-todo]');
      if (tog) {
        const t = S.todos.find(x => x.id === tog.dataset.toggleTodo);
        if (t) { t.done = !t.done; save(true); renderTodos(); }
        return;
      }
      const del = e.target.closest('[data-del-todo]');
      if (del) {
        S.todos = S.todos.filter(x => x.id !== del.dataset.delTodo);
        save(true); renderTodos();
      }
    });

    // 목표
    $('goalForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('goalTitle').value.trim();
      const amount = Number($('goalAmount').value);
      if (!title || !amount || amount < 100) { toast('이름과 목표 금액을 적어주세요'); return; }
      S.goals.push({ id: uid(), title, amount, created: Date.now() });
      $('goalTitle').value = ''; $('goalAmount').value = '';
      save(true); renderGoals(); renderHero();
    });
    $('goalList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-del-goal]');
      if (!b) return;
      S.goals = S.goals.filter(g => g.id !== b.dataset.delGoal);
      save(true); renderGoals(); renderHero();
    });

    // 꾸미기
    $('charList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-char]');
      if (!b) return;
      S.settings.character = b.dataset.char;
      applyCharacter(); save(true); renderDeco();
    });
    $('badgeList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-badge]');
      if (!b) return;
      S.settings.badge = b.dataset.badge;
      save(true); renderDeco(); renderHero();
    });
    $('badgeCustom').addEventListener('input', (e) => {
      const v = e.target.value.trim();
      S.settings.badge = v || '오늘도 화이팅';
      save(); applyCharacter(); renderHero();
      [...$('badgeList').children].forEach(c => c.classList.toggle('on', c.dataset.badge === S.settings.badge));
    });
    $('colorList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-accent]');
      if (!b) return;
      S.settings.accent = b.dataset.accent;
      applyAccent(); save(true); renderDeco();
    });

    // 설정 값
    const bindNum = (id, fn) => $(id).addEventListener('change', (e) => {
      fn(Number(e.target.value)); save(true); renderHero(); renderSettings(); renderCalendar();
    });
    bindNum('setGoal', v => { S.settings.goalHours = clamp(v || 3, 0.5, 16); });
    $('goalSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-goal-mode]');
      if (!b) return;
      if (b.dataset.goalMode === 'free') S.settings.goalHours = 0;
      else S.settings.goalHours = clamp(Number($('setGoal').value) || 3, 0.5, 16);
      save(true); renderHero(); renderSettings(); renderCalendar();
      toast(S.settings.goalHours > 0 ? '목표 시간을 켰어요' : '자유 스톱워치로 바꿨어요');
    });
    bindNum('setWage', v => { S.settings.wage = clamp(Math.round(v || WAGE_DEFAULT), 1000, 1000000); });
    $('setDayStart').addEventListener('change', (e) => {
      S.settings.dayStart = Number(e.target.value);
      currentStudyKey = studyKey();
      currentCalKey = todayKey();
      save(true);
      renderHero(); renderCalendar(); renderSettings();
      toast(`하루 초기화 시각을 ${pad(S.settings.dayStart)}:00로 바꿨어요`);
    });
    $('setDdayName').addEventListener('input', (e) => {
      S.settings.ddayName = e.target.value.trim(); save(); renderHero();
    });
    $('setDdayDate').addEventListener('change', (e) => {
      S.settings.ddayDate = e.target.value; save(true); renderHero();
    });

    // 백업 · 복원
    $('backupBtn').addEventListener('click', () => {
      const d = new Date();
      download(`studymate-${keyOf(d)}.json`, JSON.stringify(S, null, 2));
      toast('백업 파일을 저장했어요');
    });
    $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
    $('restoreFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const incoming = JSON.parse(text);
        if (!incoming.settings || !incoming.days) throw new Error('bad');
        if (!confirm('백업 파일로 지금 기록을 덮어쓸까요?')) return;
        S = merge(incoming);
        applyTheme(); applyCharacter(); save(true);
        renderHero(); renderCalendar(); renderMemos(); renderTodos(); renderGoals();
        toast('기록을 복원했어요');
      } catch (err) {
        toast('복원할 수 없는 파일이에요');
      }
      e.target.value = '';
    });
    $('clearTodayBtn').addEventListener('click', () => {
      if (!confirm('오늘 공부 기록을 지울까요? (되돌릴 수 없어요)')) return;
      const d = today();
      S.total.seconds = Math.max(0, S.total.seconds - d.seconds);
      S.total.earned = Math.max(0, S.total.earned - (d.earned || 0));
      d.seconds = 0; d.earned = 0; d.firstStart = '';
      setRunning(false); save(true); renderHero(); renderCalendar();
      toast('오늘 기록을 비웠어요');
    });
    $('resetAllBtn').addEventListener('click', () => {
      if (!confirm('모든 기록과 설정을 처음 상태로 되돌릴까요? (되돌릴 수 없어요)')) return;
      const theme = S.settings.theme;
      S = DEFAULT();
      S.settings.theme = theme;
      applyTheme(); applyCharacter(); save(true);
      renderHero(); renderCalendar(); renderMemos(); renderTodos(); renderGoals(); renderSettings();
      toast('처음 상태로 돌아갔어요');
    });

    // 단축키
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      if (e.code === 'Space') { e.preventDefault(); setRunning(!S.timer.running); }
      else if (e.key === 'd' || e.key === 'D') { $('themeBtn').click(); }
      else if (e.key === 'f' || e.key === 'F') { toggleCollapse(); }
    });

    // 저장 시점
    window.addEventListener('beforeunload', () => { save(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });
  }

  function toggleCollapse() {
    if (window.studymate && window.studymate.setCollapsed) {
      const next = !document.body.classList.contains('collapsed');
      window.studymate.setCollapsed(next);
    } else {
      document.body.classList.toggle('collapsed');
      toast(document.body.classList.contains('collapsed') ? '접었어요 · 다시 누르면 펼쳐져요' : '펼쳤어요');
    }
  }

  /* ─────────────── 부팅 ─────────────── */
  async function boot() {
    let raw = null;
    if (window.studymate && window.studymate.load) {
      try { raw = await window.studymate.load(); } catch (e) {}
    }
    if (!raw) {
      try { raw = localStorage.getItem(KEY); } catch (e) {}
    }
    if (raw) {
      try { S = merge(JSON.parse(raw)); } catch (e) { S = DEFAULT(); }
    }

    // 닫혀 있던 동안의 시간은 적립하지 않아요
    if (S.timer.running && (!S.timer.lastAt || Date.now() - S.timer.lastAt > 120000)) {
      S.timer.running = false;
      S.timer.lastAt = null;
    }
    if (S.timer.running) S.timer.lastAt = Date.now();

    const now = new Date();
    viewY = now.getFullYear();
    viewM = now.getMonth();
    selectedKey = todayKey();
    currentStudyKey = studyKey();
    currentCalKey = todayKey();

    if (S.settings.pin) {
      $('pinBtn').classList.add('pinned');
      $('pinBtn').textContent = '고정됨';
      $('pinBtnHome').classList.add('on');
    }

    applyTheme();
    applyCharacter();
    bind();
    renderDeco();
    renderHero();
    renderCalendar();
    renderMemos();
    renderTodos();
    renderGoals();
    switchTab('cal');

    if (window.studymate && window.studymate.onCollapsed) {
      window.studymate.onCollapsed((v) => {
        document.body.classList.toggle('collapsed', !!v);
        renderHero();
      });
      try {
        const c = await window.studymate.isCollapsed();
        document.body.classList.toggle('collapsed', !!c);
      } catch (e) {}
    }

    setInterval(loop, 250);
    setInterval(() => { if (!S.timer.running) renderHero(); }, 30000);

    // PWA
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
