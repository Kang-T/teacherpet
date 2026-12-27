// 티처펫 v2 — 작은 친환경 퇴비 텃밭 (실과 [6실04-08][6실04-09] 퇴비 순환).
// 닭/돼지 똥을 치우면 퇴비가 쌓이고, 텃밭에 퇴비·물을 주어 3단계(새싹→성장→수확)로 키운다.
(function (g) {
  const TP = (g.TP = g.TP || {});

  const STAGE_KO = ['비어 있는 흙', '새싹이 돋았어요', '잎이 무럭무럭', '수확할 수 있어요!'];

  function ensure(state) {
    if (!state.garden || typeof state.garden !== 'object') {
      state.garden = { compost: 0, stage: 0, wateredDay: '', harvestCount: 0, veggies: 0, vegDay: '' };
    }
    const gd = state.garden;
    if (typeof gd.compost !== 'number' || !Number.isFinite(gd.compost)) gd.compost = 0;
    if (typeof gd.stage !== 'number' || !Number.isFinite(gd.stage)) gd.stage = 0;
    if (typeof gd.harvestCount !== 'number' || !Number.isFinite(gd.harvestCount)) gd.harvestCount = 0;
    if (typeof gd.veggies !== 'number' || !Number.isFinite(gd.veggies)) gd.veggies = 0;
    if (typeof gd.wateredDay !== 'string') gd.wateredDay = '';
    if (typeof gd.vegDay !== 'string') gd.vegDay = '';
    return gd;
  }

  function addCompost(state, n) {
    const gd = ensure(state);
    gd.compost = Math.min(30, gd.compost + (n === undefined ? 1 : Math.max(0, n | 0)));
    return gd.compost;
  }

  function tend(state, todayStr, ignoreDailyCap) {
    const gd = ensure(state);
    if (gd.stage >= 3) return { ok: false, reason: 'ripe', msg: '🌱 이미 다 자랐어요! 먼저 채소를 수확해 주세요.' };
    if (gd.compost < 1) return { ok: false, reason: 'no_compost', msg: '💩 퇴비가 없어요. 마당 똥을 치우면 퇴비가 모여요!' };
    if (!ignoreDailyCap && gd.wateredDay === todayStr) {
      return { ok: false, reason: 'done_today', msg: '💧 오늘은 이미 퇴비와 물을 줬어요. 내일 더 자라요!' };
    }
    gd.compost -= 1;
    gd.stage = Math.min(3, gd.stage + 1);
    gd.wateredDay = todayStr || '';
    return {
      ok: true,
      stage: gd.stage,
      compost: gd.compost,
      msg: `🌱 퇴비와 물을 줬어요! (${STAGE_KO[gd.stage]})`,
    };
  }

  function harvest(state) {
    const gd = ensure(state);
    if (gd.stage < 3) return { ok: false, reason: 'not_ripe', msg: '🌱 아직 자라는 중이에요. 3단계가 되면 수확할 수 있어요!' };
    gd.stage = 0;
    gd.wateredDay = '';
    gd.harvestCount += 1;
    gd.veggies = Math.min(30, gd.veggies + 3);
    return { ok: true, got: 3, veggies: gd.veggies, harvestCount: gd.harvestCount, msg: '🥕 싱싱한 채소 3개를 수확했어요! 친구들에게 간식으로 줄 수 있어요.' };
  }

  function feedVeggie(state, todayStr) {
    const gd = ensure(state);
    if (gd.veggies < 1) return { ok: false, reason: 'no_veg', msg: '🥬 수확한 채소가 없어요. 텃밭에서 키워 보세요!' };
    gd.veggies -= 1;
    gd.vegDay = todayStr || '';
    return { ok: true, veggies: gd.veggies, msg: '🥬 싱싱한 채소 간식을 나눠 줬어요! 친구들이 기운을 얻었어요.' };
  }

  function summary(state, todayStr) {
    const gd = ensure(state);
    return {
      compost: gd.compost,
      stage: gd.stage,
      stageKo: STAGE_KO[Math.max(0, Math.min(3, gd.stage | 0))],
      wateredToday: gd.wateredDay === todayStr,
      harvestCount: gd.harvestCount,
      veggies: gd.veggies,
      canTend: gd.stage < 3 && gd.compost >= 1 && gd.wateredDay !== todayStr,
      canHarvest: gd.stage >= 3,
      canFeed: gd.veggies >= 1,
    };
  }

  TP.garden = { ensure, addCompost, tend, harvest, feedVeggie, summary, STAGE_KO };
})(typeof window !== 'undefined' ? window : globalThis);
