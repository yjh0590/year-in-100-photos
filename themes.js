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

  function applyTheme(element, { border, background, mat, card, dot }) {
    element.style.setProperty('--theme-border', border);
    element.style.setProperty('--theme-background', background);
    element.style.setProperty('--theme-mat', mat);
    element.style.setProperty('--theme-card', card);
    element.style.setProperty('--theme-dot', dot);
  }

  if (typeof module === 'object') module.exports = { THEMES, applyTheme };
  else window.Themes = { THEMES, applyTheme };
})();
