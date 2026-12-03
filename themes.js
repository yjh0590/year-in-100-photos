// 액자 안팎의 색을 화면 미리보기와 이미지 저장에 함께 쓴다.
(function () {
  const THEMES = {
    personal: { label: '나 자신', border: '#486449', background: '#e5eddc', mat: '#f8faf1', card: '#e4ecd9', dot: '#afbea5' },
    couple: { label: '커플', border: '#8c4e64', background: '#f4e0e7', mat: '#fff6f8', card: '#f4e4eb', dot: '#d9acbe' },
    family: { label: '가족', border: '#885332', background: '#f5e5d2', mat: '#fffbf3', card: '#f2e5d4', dot: '#dfbd9b' },
    friends: { label: '친구', border: '#684e92', background: '#ece4f8', mat: '#fbf7ff', card: '#eee5f7', dot: '#cbb7e5' },
    work: { label: '회사·팀', border: '#375e79', background: '#e0edf5', mat: '#f5faff', card: '#e1edf5', dot: '#a9c9df' },
    other: { label: '기타', border: '#745e36', background: '#efe9d8', mat: '#fdfaf2', card: '#eee7d6', dot: '#cabd98' },
  };

  const FRAME_COLORS = {
    auto: { label: '모양에 맞게' },
    berry: { label: '크랜베리', edge: '#b44059', trim: '#f3ae9c' },
    evergreen: { label: '솔잎 초록', edge: '#28745d', trim: '#c3d19e' },
    sunrise: { label: '해돋이 주황', edge: '#b95031', trim: '#ffd288' },
    frost: { label: '눈꽃 파랑', edge: '#496fb0', trim: '#c2e3f5' },
    lilac: { label: '라일락', edge: '#7b53a4', trim: '#e4c2f2' },
  };

  const MONTH_TONES = ['#436887', '#826b92', '#567140', '#427f6a', '#8a743c', '#a35e43',
    '#a45956', '#936928', '#947139', '#925b50', '#786687', '#4e7c88'];
  const monthTone = (month) => MONTH_TONES[month - 1];

  function frameColorOf(value) {
    return Object.hasOwn(FRAME_COLORS, value) ? value : 'auto';
  }

  function frameTheme(category, color, automaticColor) {
    const theme = THEMES[category];
    const choice = frameColorOf(color);
    const palette = FRAME_COLORS[choice === 'auto' ? automaticColor : choice];
    return { ...theme, edge: palette?.edge || theme.border, trim: palette?.trim || theme.dot };
  }

  function applyTheme(element, { border, background, mat, card, dot, edge, trim }) {
    element.style.setProperty('--theme-border', border);
    element.style.setProperty('--theme-background', background);
    element.style.setProperty('--theme-mat', mat);
    element.style.setProperty('--theme-card', card);
    element.style.setProperty('--theme-dot', dot);
    element.style.setProperty('--frame-edge', edge);
    element.style.setProperty('--frame-trim', trim);
  }

  if (typeof module === 'object') module.exports = { THEMES, FRAME_COLORS, frameColorOf };
  else window.Themes = { THEMES, FRAME_COLORS, frameColorOf, frameTheme, applyTheme, monthTone };
})();
