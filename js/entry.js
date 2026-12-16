// 入口ページのQRコード（このページ自身のURL）
(() => {
  const q = qrcode(0, 'M');
  q.addData(location.href.split(/[?#]/)[0]);
  q.make();
  document.getElementById('qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
})();
