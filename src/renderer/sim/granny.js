// 숲지기 다람 — 학교 뒤 작은 생태 숲마당의 안내자.
// 잔소리하지 않고, 실패를 나무라지 않아요. 관찰 질문으로 호기심을 열어 주는 동반자예요.
// (내부 모듈명 TP.granny 는 기존 자동 검수 호환을 위해 그대로 유지해요.)
(function (g) {
  const TP = (g.TP = g.TP || {});

  const GUIDE = {
    often:     { label: '자주 여쭤볼래요', desc: '숲지기 다람이 먼저 알려 줘요', nudge: true,  detail: false },
    sometimes: { label: '가끔 여쭤볼래요', desc: '물어보면 알려 줘요',          nudge: false, detail: false },
    alone:     { label: '혼자 해볼래요',   desc: '스스로 관찰해 볼 거예요',      nudge: false, detail: true },
  };

  const INTRO = [
    '안녕! 나는 이 숲마당을 함께 돌보는 숲지기 다람이에요.',
    '학교 담장 뒤 작은 문을 열면 우리 반만의 생태 숲마당이 펼쳐져요.',
  ];

  const STEPS = [
    { id: 'feed',  say: '먼저 마당의 모이통을 눌러 채워 줄까요?', done: (s) => s.feed >= 90 },
    { id: 'water', say: '좋아요! 이제 물통도 눌러 채워 주세요.', done: (s) => s.water >= 90 },
    { id: 'warm',  say: '보온등은 켜 두었어요. 갓 태어난 병아리는 스스로 체온을 지키기 어려워서 이 불빛 아래로 모인답니다.', next: true, done: () => false },
    { id: 'again', say: '잘했어요! 이제 하루에 한 번씩 들러 먹이·물·보온등·퇴비만 챙겨 주면 충분해요.', done: () => false, last: true },
  ];

  const QUESTS = [
    { id: 'feed',  icon: '🌾', title: '모이통 채우기',       hint: '마당의 모이통을 눌러 보세요',                 done: (c) => c.s.feed >= 90 },
    { id: 'water', icon: '💧', title: '물통 채우기',         hint: '마당의 물통을 눌러 보세요',                   done: (c) => c.s.water >= 90 },
    { id: 'warm',  icon: '🔥', title: '보온등 세기 바꿔 보기', hint: '보온등을 눌러 알맞은 온도를 찾아보세요 (끄지 않게 살펴봐요)', done: (c) => !!((c.s.quest || {}).acts || {}).lamp },
    { id: 'worm',  icon: '🐛', title: '병아리에게 벌레 주기', hint: '벌레통에서 벌레를 끌어다 병아리 앞에 놓아 보세요', done: (c) => !!((c.s.quest || {}).acts || {}).worm },
    { id: 'pet',   icon: '🤚', title: '병아리 쓰다듬기',     hint: '병아리를 마우스로 살살 문질러 보세요',          done: (c) => !!((c.s.quest || {}).acts || {}).pet },
    { id: 'dex',   icon: '🔍', title: '닭의 행동 하나 찾기',  hint: '모래 목욕·깃털 다듬기 같은 행동을 할 때 눌러 보세요', done: (c) => Object.keys(c.s.dex || {}).length > 0 },
    { id: 'dig',   icon: '🕳️', title: '땅 파서 지렁이 찾기',  hint: '빈 땅을 꾹 누르고 있으면 가끔 지렁이가 나와요', done: (c) => !!((c.s.quest || {}).acts || {}).dig },
    { id: 'poop',  icon: '🧹', title: '똥 치우기',           hint: '마당의 똥을 눌러 치우면 퇴비 텃밭에 쓸 수 있어요', when: (c) => c.poops >= 2, done: (c) => c.poops === 0 },
    { id: 'young', icon: '🌱', title: '병아리를 어린닭으로 키우기', hint: '매일 모이와 물을 챙기면 며칠 뒤 어린닭이 돼요', done: (c) => c.birds.some((b) => ['young', 'hen', 'rooster'].includes(b.d.stage)) },
    { id: 'adult', icon: '🐔', title: '어른 닭으로 키우기',   hint: '어린닭도 꾸준히 돌보면 암탉·수탉으로 자라요',    done: (c) => c.birds.some((b) => ['hen', 'rooster'].includes(b.d.stage)) },
  ];

  const CHAPTERS = {
    1: { title: '병아리와 첫 만남',  say: '이 작은 병아리를 함께 관찰해 볼까요? 아직 갓 태어나서 세상이 온통 새롭대요.' },
    2: { title: '별명과 성격',        say: '가만히 지켜보면 이 아이만의 버릇이 보여요. 별명을 지어 주면 더 반가워져요.' },
    3: { title: '어린닭',             say: '볏이 자라기 시작했네요! 이제 암컷인지 수컷인지 관찰해 볼 수 있어요.' },
    4: { title: '어른이 된 닭',       say: '어느새 어른 닭이 되었어요. 우리 반 숲마당의 든든한 가족이네요!' },
  };

  function advise(s, birds, HYG, caredToday) {
    const chicks = birds.filter((b) => b.d.stage === 'chick');
    const cold = chicks.filter((b) => b.comfort && b.comfort.state === 'cold');
    const hot = chicks.filter((b) => b.comfort && b.comfort.state === 'hot');
    const sick = birds.find((b) => b.d.sick);
    const hurt = birds.find((b) => b.d.hurt);
    const hungry = birds.filter((b) => b.d.stage !== 'egg' && b.d.hunger < 30);
    const thirsty = birds.filter((b) => b.d.stage !== 'egg' && b.d.thirst < 30);
    const dirty = birds.filter((b) => (b.d.clean ?? 85) < 35);
    const eggs = birds.filter((b) => b.d.stage === 'egg');
    const lv = HYG ? HYG.level(s.ammonia) : 'ok';

    if (sick) return `${sick.d.name}(이)가 아파 보여요. 약을 준비해서 챙겨 줄까요?`;
    if (hurt) return `${hurt.d.name}(이)가 조금 다쳤어요. 오늘 조용히 돌봐 주면 나을 거예요.`;
    if (s.water < 15) return '물통이 거의 비었어요. 물을 채워 줄까요?';
    if (s.feed < 15) return '모이통이 비었어요. 모이를 채워 줄까요?';
    if (cold.length) return '병아리들이 등 아래로 모여 웅크리고 있어요. 지금 추울까요? 보온등을 조금 올려 보세요.';
    if (hot.length) return '병아리들이 가장자리에서 헐떡이고 있어요. 너무 더운 걸까요? 보온등을 낮춰 보세요.';
    if (lv === 'bad') return '닭장 냄새가 심해요. 똥을 치워 퇴비로 모으고 깔짚을 갈아 주세요.';
    if (lv === 'smell') return '조금씩 냄새가 나기 시작했어요. 똥을 치우면 텃밭 퇴비도 늘어나요.';
    if (thirsty.length) return '목말라하는 친구가 있어요. 물통을 살펴볼까요?';
    if (hungry.length) return '배고파하는 친구가 있어요. 모이통을 채워 줄까요?';
    if (dirty.length) return '깃털이 조금 지저분하네요. 모래 목욕터에서 스스로 씻을 거예요.';
    if ((s.bedding ?? 100) < 30) return '깔짚이 축축해졌어요. 갈아 주면 훨씬 쾌적해져요.';
    if (eggs.length && caredToday && eggs.some((e) => !caredToday(e.d))) return '둥지의 알을 하루 한 번씩 따뜻하게 품어 주세요.';
    return '오늘은 별일 없이 평온해요. 가만히 관찰하는 것도 훌륭한 돌봄이에요.';
  }

  const has = (c, st) => c.birds.some((b) => b.d.stage === st && !b.visitor);
  const ASK = [
    { q: '코인은 어떻게 모아요?', a: '모든 닭에게 모이와 물을 챙기면 하루 한 번 감사 용돈을 드려요.\n새 행동을 찾아 도감을 채우거나 퀴즈를 풀거나 달걀을 팔아도 조금씩 모여요.\n오래 켜 둔다고 더 주지는 않아요. 하루 한 번 돌봐 주면 충분해요.' },
    { q: '병아리는 왜 닭장에 안 들어가요?', when: (c) => has(c, 'chick'), a: '병아리는 아직 스스로 몸을 데우기 어려워요.\n그래서 보온등 밑이 병아리의 집이에요. 솜털이 깃털로 바뀌면 그때 닭장으로 들어가요.' },
    { q: '병아리가 왜 삐약삐약 울어요?', when: (c) => has(c, 'chick'), a: '계속 크게 운다면 춥거나 배고프거나 혼자 떨어졌다는 신호일 수 있어요.\n보온등과 모이통을 살펴볼까요? 편해지면 작게 삐삐 하며 조용해져요.' },
    { q: '언제 커요?', a: '시간이 아니라 실제로 돌본 날이 쌓여야 자라요.\n모이와 물을 챙긴 날이 하루씩 기록돼요. 성장 칸에서 남은 날을 확인해 보세요.' },
    { q: '알은 언제 낳아요?', a: '다 자란 암탉이 건강하면 거의 하루에 하나씩 알을 낳아요.\n깔짚이 지저분하거나 냄새가 심하면 알을 쉬기도 하니 자주 살펴봐요.' },
    { q: '벌레를 줬는데 왜 안 먹어요?', a: '벌레가 움직여서 닭이 쫓아가며 쪼다가 물어야 먹어요.\n잠시 기다려 보세요. 친구가 많으면 물고 달아나는 재미있는 모습도 보여요.' },
    { q: '닭이 왜 자고 있어요?', a: '수업 종이 울렸거나 한참 아무도 안 보면 동물들도 조용히 쉬어요.\n지붕 위에 파란 z z Z 가 떠 있다면 낮잠 중이에요. 쉬는 시간이 되면 깨어나요.' },
    { q: '닭이 떠날 수도 있어요?', a: '등교일 기준으로 닷새 동안 돌봄이 없으면 숲마당 너머 큰 농장으로 떠날 수 있어요.\n주말과 방학은 세지 않아요. 사흘째가 되면 숲지기 다람이 먼저 알려 드려요.' },
    { q: '돼지는 어떻게 태어나요?', when: (c) => !!(c.s.pigs && c.s.pigs.on), a: '닭은 알을 낳아 품지만, 돼지는 엄마 배 속에서 새끼가 자라 태어나요.\n태어난 뒤에는 한동안 엄마 젖을 먹어요. 알을 낳는 동물과 무엇이 다를까요?' },
    { q: '돼지는 더러운 동물이에요?', when: (c) => !!(c.s.pigs && c.s.pigs.on), a: '아니에요! 돼지는 먹고 자는 곳을 깨끗하게 두고 한쪽 구석 화장실만 써요.\n진흙에 뒹구는 건 땀샘이 적어서 몸을 시원하게 식히려는 행동이에요.' },
    { q: '돼지는 어떻게 또 새끼를 배요?', when: (c) => !!(c.s.pigs && c.s.pigs.on && c.s.pigs.litters >= 1), a: '새끼는 엄마 돼지와 아빠 돼지가 모두 있어야 생겨요.\n우리 어미 돼지는 이웃 숲의 아빠 돼지를 만나고 왔어요.\n더 궁금하면 선생님과 함께 이야기해 보세요.' },
    { q: '돼지는 고기가 되나요?', when: (c) => !!(c.s.pigs && c.s.pigs.on), a: '정말 중요한 질문이에요. 선생님과 함께 깊이 이야기해 보세요.\n우리 숲마당의 돼지들은 함께 돌보는 친구예요. 다 자라면 넓은 숲 농장으로 이사 가요.' },
    { q: '친구 닭은 어떻게 불러요?', a: '[🐔 내 닭 코드]를 누르면 짧은 코드가 나와요. 친구에게 알려 주세요.\n친구 코드를 받아 [🤝 친구 닭 부르기]에 넣으면 하루 동안 놀러 와요.' },
  ];

  TP.granny = { GUIDE, INTRO, STEPS, QUESTS, CHAPTERS, ASK, advise };
})(typeof window !== 'undefined' ? window : module.exports);
