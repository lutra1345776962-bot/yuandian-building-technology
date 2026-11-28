const target = new URL(document.getElementById('course').href);
if (location.hash.startsWith('#/')) target.hash = location.hash;

if (new URLSearchParams(location.search).get('export') === '1') {
  const button = document.getElementById('download');
  const status = document.getElementById('status');
  document.getElementById('export').hidden = false;
  button.addEventListener('click', () => {
    let data;
    try {
      data = localStorage.getItem('architecture-course-v1');
    } catch {
      status.textContent = '当前浏览器无法读取学习记录。';
      return;
    }
    if (!data) {
      status.textContent = '当前浏览器中没有旧学习记录。';
      return;
    }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = '建筑技术学习记录.json';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = '已生成学习记录下载。';
  });
} else {
  location.replace(target.href);
}
