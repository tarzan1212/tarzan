// 정답 위치를 1~4번에 고르게 배치한다. 모델이 정한 위치는 쓰지 않는다.
export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// count개 문제의 정답 번호(1~4)를 최대한 고르게 만든 뒤 섞는다.
export function answerSlots(count) {
  return shuffle(Array.from({ length: count }, (_, i) => (i % 4) + 1));
}

// correct 1개 + wrong 3개 이상 → 보기 4개와 정답 번호
export function place(correct, wrong, slot) {
  const w = shuffle(wrong).slice(0, 3);
  const options = [];
  let wi = 0;
  for (let k = 1; k <= 4; k++) options.push(k === slot ? correct : w[wi++]);
  return { options, answer: slot };
}
