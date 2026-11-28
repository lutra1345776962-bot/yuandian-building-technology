const status = document.getElementById('status');
document.getElementById('download').addEventListener('click', () => {
  let record;
  try {
    record = localStorage.getItem('architecture-course-v1');
  } catch {
    status.textContent = '当前浏览器无法读取学习记录。';
    return;
  }
  if (!record) {
    status.textContent = '当前浏览器中没有学习记录。';
    return;
  }
  const url = URL.createObjectURL(new Blob([record], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '建筑技术学习记录.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = '已生成学习记录下载。';
});
