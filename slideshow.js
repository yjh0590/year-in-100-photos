// 1년 돌려보기: 사진을 날짜순으로 한 장씩 넘겨 보는 전체 화면 슬라이드쇼.
(function () {
  const INTERVAL = 3500;
  const dlg = document.querySelector('#show');
  const img = document.querySelector('#show-img');
  const dateEl = document.querySelector('#show-date');
  const memoEl = document.querySelector('#show-memo');
  const countEl = document.querySelector('#show-count');
  const playBtn = document.querySelector('#show-play');

  let list = [];
  let urlOf = null;
  let index = 0;
  let timer = null;

  function longDate(iso) {
    return `${iso.slice(0, 4)}년 ${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일`;
  }

  function show(i) {
    index = (i + list.length) % list.length;
    const p = list[index];
    img.classList.remove('in');
    img.onload = () => img.classList.add('in');
    img.src = urlOf(p);
    dateEl.textContent = longDate(p.takenAt);
    memoEl.textContent = p.memo || '';
    countEl.textContent = `${index + 1} / ${list.length}`;
  }

  function setPlaying(on) {
    clearInterval(timer);
    timer = null;
    if (on) {
      timer = setInterval(() => {
        if (index === list.length - 1) setPlaying(false); // 마지막 장에서 멈춘다
        else show(index + 1);
      }, INTERVAL);
    }
    playBtn.textContent = on ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', on ? '멈춤' : '재생');
  }

  function step(d) {
    show(index + d);
    if (timer) setPlaying(true); // 손으로 넘기면 타이머를 처음부터 다시
  }

  dlg.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'prev') step(-1);
    else if (act === 'next') step(1);
    else if (act === 'play') setPlaying(!timer);
    else if (act === 'close') dlg.close();
    else if (e.target.closest('.show-stage')) {
      // 화면 왼쪽 1/3을 누르면 이전, 나머지는 다음
      step(e.clientX < window.innerWidth / 3 ? -1 : 1);
    }
  });

  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === ' ') { e.preventDefault(); setPlaying(!timer); }
  });

  dlg.addEventListener('close', () => {
    setPlaying(false);
    img.removeAttribute('src');
  });

  function open(photos, getUrl) {
    if (!photos.length) return;
    list = photos;
    urlOf = getUrl;
    dlg.showModal();
    show(0);
    setPlaying(true);
  }

  window.Slideshow = { open };
})();
