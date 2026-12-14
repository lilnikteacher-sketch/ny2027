/* ============================================================
   Новогодняя ёлка школы
   ============================================================ */

   const API_URL = 'https://script.google.com/macros/s/AKfycbzHgymlYWYpKjqCOqPOhhjvQjHRskg5Dj642iF7qkjpWPmiLEBoEdUC9rOgR83v-HuiUg/exec';
   const ADMIN_PASSWORD = 'ТагШПМ2026';
   
   const DEFAULT_BALL_BG = 'radial-gradient(circle at 30% 30%, #eaf6ff, #7fb8e0 45%, #3a7fb8 100%)';
   
   const TREE_BOUNDS = {
     top:    0.06,
     bottom: 0.92,
     left:   0.10,
     right:  0.90
   };
   
   let state = {
     star: {
       title: 'С Новым 2026 годом!',
       message: 'Пусть этот год принесёт только радость, удачу и пятёрки!'
     },
     balls: []
   };
   
   let isAdmin = false;
   let hasUnsavedChanges = false;
   let editingBallId = null;
   let pendingBallImage = null;
   let viewingBallId = null;
   let viewingStar = false;
   
   /* ---------- DOM ---------- */
   const $ = sel => document.querySelector(sel);
   
   const stage        = $('#stage');
   const ballsLayer   = $('#ballsLayer');
   const starEl       = $('#star');
   const garlandsG    = $('#garlands');
   
   const btnCreateBall = $('#btnCreateBall');
   const btnAdminLogin = $('#btnAdminLogin');
   const btnAdminLogout= $('#btnAdminLogout');
   const btnSaveAll    = $('#btnSaveAll');
   const btnSaveMyBall = $('#btnSaveMyBall');
   
   const btnExportImage = $('#btnExportImage');
   const btnExportPDF   = $('#btnExportPDF');
   
   const ballModal     = $('#ballModal');
   const modalTitle    = $('#modalTitle');
   const ballPreview   = $('#ballPreview');
   const imgUpload     = $('#imgUpload');
   const btnClearImage = $('#btnClearImage');
   const inpName       = $('#inpName');
   const inpClass      = $('#inpClass');
   const inpMsg        = $('#inpMsg');
   const btnSaveBall   = $('#btnSaveBall');
   const btnDeleteBall = $('#btnDeleteBall');
   const btnCloseModal = $('#btnCloseModal');
   
   const viewModal            = $('#viewModal');
   const viewBallImg          = $('#viewBallImg');
   const viewStarImg          = $('#viewStarImg');
   const viewName             = $('#viewName');
   const viewClass            = $('#viewClass');
   const viewMsg              = $('#viewMsg');
   const btnViewClose         = $('#btnViewClose');
   const btnAdminEditFromView = $('#btnAdminEditFromView');
   
   const starModal     = $('#starModal');
   const starTitle     = $('#starTitle');
   const starMsg       = $('#starMsg');
   const btnSaveStar   = $('#btnSaveStar');
   const btnCloseStar  = $('#btnCloseStar');
   
   const toastEl       = $('#toast');
   
   /* ============================================================
      1. API
      ============================================================ */
   function jsonpRequest(action, callback) {
     const callbackName = 'jsonp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
     const script = document.createElement('script');
   
     window[callbackName] = function(data) {
       callback(data);
       document.body.removeChild(script);
       delete window[callbackName];
     };
   
     script.onerror = function() {
       callback({ error: 'Ошибка сети (JSONP)' });
       document.body.removeChild(script);
       delete window[callbackName];
     };
   
     script.src = `${API_URL}?action=${action}&prefix=${callbackName}&t=${Date.now()}`;
     document.body.appendChild(script);
   }
   
   function loadStateFromSheet() {
     return new Promise((resolve) => {
       jsonpRequest('getAll', function(data) {
         if (data.error) {
           console.error('Ошибка сервера:', data.error);
           showToast('Не удалось загрузить данные: ' + data.error, 'error');
           resolve(null);
           return;
         }
         resolve({
           balls: Array.isArray(data.balls) ? data.balls : [],
           star: data.star || state.star
         });
       });
     });
   }
   
   function postToSheet(payload) {
     fetch(API_URL, {
       method: 'POST',
       headers: { 'Content-Type': 'text/plain' },
       body: JSON.stringify(payload)
     }).catch(() => { /* CORS при чтении ответа — игнорируем */ });
   }
   
   function saveAllToSheet() {
     showToast('Сохранение…');
     postToSheet({
       action: 'saveAll',
       data: {
         balls: state.balls.map(b => ({
           id: b.id, x: b.x, y: b.y,
           name: b.name, class: b.class, message: b.message,
           image: b.image || null, saved: true
         })),
         star: state.star
       }
     });
     state.balls.forEach(b => b.saved = true);
     hasUnsavedChanges = false;
     renderBalls();
     updateSaveButton();
     showToast('Изменения сохранены ✅');
   }
   
   function saveStarToSheet() {
     postToSheet({
       action: 'updateStar',
       data: { title: state.star.title, message: state.star.message }
     });
   }
   
   function deleteBallFromSheet(id) {
     postToSheet({ action: 'deleteBall', id });
   }
   
   /* ============================================================
      2. УТИЛИТЫ
      ============================================================ */
   function uuid() {
     return 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
   }
   
   function showToast(msg, type = 'ok') {
     toastEl.textContent = msg;
     toastEl.className = 'toast ' + (type === 'error' ? 'error' : '');
     toastEl.classList.remove('hidden');
     clearTimeout(showToast._t);
     showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 3000);
   }
   
   function isPointOnTree(relX, relY) {
     return (
       relX >= TREE_BOUNDS.left &&
       relX <= TREE_BOUNDS.right &&
       relY >= TREE_BOUNDS.top &&
       relY <= TREE_BOUNDS.bottom
     );
   }
   
   function canPlaceBall(relX, relY, ignoreId = null) {
     const stageRect = stage.getBoundingClientRect();
     const newR = 0.021;
     for (const b of state.balls) {
       if (b.id === ignoreId) continue;
       const dx = relX - b.x;
       const dy = (relY - b.y) * (stageRect.height / stageRect.width);
       if (Math.sqrt(dx * dx + dy * dy) < newR * 2) return false;
     }
     return true;
   }
   
   /* ============================================================
      3. РЕНДЕР
      ============================================================ */
   function renderAll() {
     renderStar();
     renderBalls();
     updateSaveButton();
   }
   
   function renderStar() {
     $('#starTooltipTitle').textContent = state.star.title || '';
     $('#starTooltipMsg').textContent   = state.star.message || '';
   }
   
   function renderBalls() {
     ballsLayer.innerHTML = '';
     state.balls.forEach(ball => ballsLayer.appendChild(createBallEl(ball)));
   }
   
   function createBallEl(ball) {
     const el = document.createElement('div');
     el.className = 'ball';
     el.dataset.id = ball.id;
     el.style.left = (ball.x * 100) + '%';
     el.style.top  = (ball.y * 100) + '%';
   
     applyBallVisual(el, ball);
   
     el.addEventListener('click', () => {
       if (el.dataset.wasDragged === '1') {
         el.dataset.wasDragged = '0';
         return;
       }
       if (isAdmin) openEditBallModal(ball.id);
       else openViewBallModal(ball.id);
     });
   
     makeDraggable(el, ball);
     return el;
   }
   
   function applyBallVisual(el, ball) {
     if (ball.image) {
       el.style.background = '';
       el.style.backgroundImage = `url(${ball.image})`;
       el.style.backgroundSize = 'cover';
       el.style.backgroundPosition = 'center';
       el.style.backgroundColor = '#fff';
     } else {
       el.style.backgroundImage = '';
       el.style.background = DEFAULT_BALL_BG;
     }
   }
   
   /* ============================================================
      4. DRAG & DROP
      ============================================================ */
   function makeDraggable(el, ball) {
     if (!isAdmin && ball.saved) return;
   
     let startX, startY, startLeft, startTop, moved;
     let dragging = false;
   
     el.addEventListener('pointerdown', e => {
       if (e.button !== undefined && e.button !== 0) return;
       e.preventDefault();
       dragging = true;
       moved = false;
       startX = e.clientX; startY = e.clientY;
       startLeft = parseFloat(el.style.left);
       startTop  = parseFloat(el.style.top);
       el.classList.add('dragging');
       el.setPointerCapture(e.pointerId);
     });
   
     el.addEventListener('pointermove', e => {
       if (!dragging) return;
       const dx = e.clientX - startX;
       const dy = e.clientY - startY;
       if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
   
       const rect = stage.getBoundingClientRect();
       let newLeft = startLeft + (dx / rect.width) * 100;
       let newTop  = startTop  + (dy / rect.height) * 100;
       newLeft = Math.max(0, Math.min(100, newLeft));
       newTop  = Math.max(0, Math.min(100, newTop));
       el.style.left = newLeft + '%';
       el.style.top  = newTop + '%';
     });
   
     el.addEventListener('pointerup', e => {
       if (!dragging) return;
       dragging = false;
       el.classList.remove('dragging');
       el.releasePointerCapture(e.pointerId);
       if (!moved) return;
       el.dataset.wasDragged = '1';
   
       const relX = parseFloat(el.style.left) / 100;
       const relY = parseFloat(el.style.top)  / 100;
   
       if (!isPointOnTree(relX, relY)) {
         el.style.left = startLeft + '%';
         el.style.top  = startTop  + '%';
         showToast('Шар должен быть на ёлке 🌲', 'error');
         return;
       }
       if (!canPlaceBall(relX, relY, ball.id)) {
         el.style.left = startLeft + '%';
         el.style.top  = startTop  + '%';
         showToast('Здесь уже есть шар — выберите другое место', 'error');
         return;
       }
       ball.x = relX; ball.y = relY;
       markUnsaved();
       updateSaveButton();
     });
   }
   
   /* ============================================================
      5. ПОПАП ПРОСМОТРА
      ============================================================ */
   function openViewBallModal(id) {
     const ball = state.balls.find(b => b.id === id);
     if (!ball) return;
     viewingBallId = id;
     viewingStar = false;
   
     viewName.textContent  = ball.name || '';
     viewClass.textContent = ball.class ? `Класс: ${ball.class}` : '';
     viewMsg.textContent   = ball.message || '';
   
     viewBallImg.classList.remove('hidden');
     viewStarImg.classList.add('hidden');
   
     if (ball.image) {
       viewBallImg.style.background = '';
       viewBallImg.style.backgroundImage = `url(${ball.image})`;
       viewBallImg.style.backgroundSize = 'cover';
       viewBallImg.style.backgroundPosition = 'center';
       viewBallImg.style.backgroundColor = '#fff';
       viewBallImg.style.boxShadow = 'inset -12px -14px 40px rgba(0,0,0,0.3), 0 0 30px rgba(180,230,255,0.6)';
     } else {
       viewBallImg.style.backgroundImage = '';
       viewBallImg.style.background = DEFAULT_BALL_BG;
       viewBallImg.style.boxShadow = 'inset -12px -14px 40px rgba(0,0,0,0.4), 0 0 30px rgba(180,230,255,0.5)';
     }
   
     btnAdminEditFromView.classList.toggle('hidden', !isAdmin);
     btnAdminEditFromView.textContent = '✏️ Редактировать шар';
     viewModal.classList.remove('hidden');
     launchTinsel();
   }
   
   function openViewStarModal() {
     viewingBallId = null;
     viewingStar = true;
   
     viewName.textContent  = state.star.title || '⭐ Звезда';
     viewClass.textContent = '';
     viewMsg.textContent   = state.star.message || '';
   
     viewBallImg.classList.add('hidden');
     viewStarImg.classList.remove('hidden');
   
     btnAdminEditFromView.classList.toggle('hidden', !isAdmin);
     btnAdminEditFromView.textContent = '✏️ Редактировать звезду';
     viewModal.classList.remove('hidden');
     launchTinsel();
   }
   
   function closeViewModal() {
     viewModal.classList.add('hidden');
     viewingBallId = null;
     viewingStar = false;
   }
   btnViewClose.addEventListener('click', closeViewModal);
   viewModal.addEventListener('click', e => {
     if (e.target === viewModal) closeViewModal();
   });
   
   btnAdminEditFromView.addEventListener('click', () => {
     const wasStar = viewingStar;
     const ballId  = viewingBallId;
     closeViewModal();
   
     if (wasStar) {
       starTitle.value = state.star.title || '';
       starMsg.value   = state.star.message || '';
       starModal.classList.remove('hidden');
       starTitle.focus();
     } else if (ballId) {
       openEditBallModal(ballId);
     }
   });
   
   /* ============================================================
      6. МИШУРА
      ============================================================ */
   const tinselCanvas = $('#tinselCanvas');
   const tinselCtx = tinselCanvas.getContext('2d');
   let tinselParticles = [];
   let tinselRAF = null;
   
   function resizeTinselCanvas() {
     tinselCanvas.width  = window.innerWidth;
     tinselCanvas.height = window.innerHeight;
   }
   window.addEventListener('resize', resizeTinselCanvas);
   
   const TINSEL_COLORS = ['#ffd700', '#ff3b3b', '#3bd4ff', '#c83bff', '#3bff8c', '#ffffff', '#ff8c00'];
   
   function launchTinsel() {
     resizeTinselCanvas();
     tinselCanvas.classList.remove('hidden');
     tinselParticles = [];
     const cx = window.innerWidth / 2;
     const cy = window.innerHeight / 2;
     for (let i = 0; i < 140; i++) {
       const angle = Math.random() * Math.PI * 2;
       const speed = 4 + Math.random() * 10;
       tinselParticles.push({
         x: cx, y: cy,
         vx: Math.cos(angle) * speed,
         vy: Math.sin(angle) * speed - 3,
         w: 6 + Math.random() * 10,
         h: 3 + Math.random() * 5,
         rot: Math.random() * Math.PI * 2,
         vr: (Math.random() - 0.5) * 0.3,
         color: TINSEL_COLORS[Math.floor(Math.random() * TINSEL_COLORS.length)],
         life: 1,
         decay: 0.008 + Math.random() * 0.008,
         sway: Math.random() * Math.PI * 2
       });
     }
     cancelAnimationFrame(tinselRAF);
     animateTinsel();
   }
   
   function animateTinsel() {
     tinselCtx.clearRect(0, 0, tinselCanvas.width, tinselCanvas.height);
     let alive = false;
     tinselParticles.forEach(p => {
       if (p.life <= 0) return;
       alive = true;
       p.vy += 0.18;
       p.vx *= 0.995;
       p.x += p.vx + Math.sin(p.sway + p.life * 10) * 0.6;
       p.y += p.vy;
       p.rot += p.vr;
       p.sway += 0.1;
       p.life -= p.decay;
       tinselCtx.save();
       tinselCtx.globalAlpha = Math.max(0, p.life);
       tinselCtx.translate(p.x, p.y);
       tinselCtx.rotate(p.rot);
       tinselCtx.fillStyle = p.color;
       tinselCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
       tinselCtx.restore();
     });
     if (alive) tinselRAF = requestAnimationFrame(animateTinsel);
     else {
       tinselCanvas.classList.add('hidden');
       tinselCtx.clearRect(0, 0, tinselCanvas.width, tinselCanvas.height);
     }
   }
   
   /* ============================================================
      7. МОДАЛКА СОЗДАНИЯ / РЕДАКТИРОВАНИЯ
      ============================================================ */
   function openCreateBallModal() {
     editingBallId = null;
     pendingBallImage = null;
     modalTitle.textContent = 'Создать шар';
     ballPreview.style.backgroundImage = '';
     ballPreview.style.background = DEFAULT_BALL_BG;
     imgUpload.value = '';
     inpName.value = ''; inpClass.value = ''; inpMsg.value = '';
     btnDeleteBall.classList.add('hidden');
     btnSaveBall.textContent = 'Сохранить шар';
     ballModal.classList.remove('hidden');
     inpName.focus();
   }
   
   function openEditBallModal(id) {
     const ball = state.balls.find(b => b.id === id);
     if (!ball) return;
     editingBallId = id;
     modalTitle.textContent = 'Редактировать шар';
     inpName.value  = ball.name || '';
     inpClass.value = ball.class || '';
     inpMsg.value   = ball.message || '';
   
     if (ball.image) {
       pendingBallImage = ball.image;
       ballPreview.style.background = '';
       ballPreview.style.backgroundImage = `url(${ball.image})`;
     } else {
       pendingBallImage = null;
       ballPreview.style.backgroundImage = '';
       ballPreview.style.background = DEFAULT_BALL_BG;
     }
   
     imgUpload.value = '';
     btnDeleteBall.classList.remove('hidden');
     btnSaveBall.textContent = 'Сохранить изменения';
     ballModal.classList.remove('hidden');
   }
   
   function closeBallModal() {
     ballModal.classList.add('hidden');
     editingBallId = null;
     pendingBallImage = null;
   }
   
   imgUpload.addEventListener('change', e => {
     const f = e.target.files[0];
     if (!f) return;
     if (f.size > 3 * 1024 * 1024) {
       showToast('Файл слишком большой (макс. 3 МБ)', 'error');
       imgUpload.value = '';
       return;
     }
     const reader = new FileReader();
     reader.onload = ev => {
       compressImage(ev.target.result, 300, 300).then(compressed => {
         pendingBallImage = compressed;
         ballPreview.style.background = '';
         ballPreview.style.backgroundImage = `url(${compressed})`;
       });
     };
     reader.readAsDataURL(f);
   });
   
   btnClearImage.addEventListener('click', () => {
     pendingBallImage = null;
     ballPreview.style.backgroundImage = '';
     ballPreview.style.background = DEFAULT_BALL_BG;
     imgUpload.value = '';
   });
   
   function compressImage(dataUrl, maxW, maxH) {
     return new Promise(resolve => {
       const img = new Image();
       img.onload = () => {
         let { width, height } = img;
         const ratio = Math.min(maxW / width, maxH / height, 1);
         width  = Math.round(width  * ratio);
         height = Math.round(height * ratio);
         const canvas = document.createElement('canvas');
         canvas.width = width; canvas.height = height;
         canvas.getContext('2d').drawImage(img, 0, 0, width, height);
         resolve(canvas.toDataURL('image/jpeg', 0.85));
       };
       img.onerror = () => resolve(dataUrl);
       img.src = dataUrl;
     });
   }
   
   btnSaveBall.addEventListener('click', () => {
     const name = inpName.value.trim();
     const cls  = inpClass.value.trim();
     const msg  = inpMsg.value.trim();
     if (!name) { showToast('Введите имя', 'error'); inpName.focus(); return; }
     if (!cls)  { showToast('Введите класс', 'error'); inpClass.focus(); return; }
   
     if (editingBallId) {
       const ball = state.balls.find(b => b.id === editingBallId);
       if (!ball) return;
       ball.name = name; ball.class = cls; ball.message = msg;
       if (pendingBallImage) ball.image = pendingBallImage;
       else delete ball.image;
       closeBallModal();
       renderBalls();
       markUnsaved();
       updateSaveButton();
       showToast('Шар обновлён. Не забудьте сохранить.');
     } else {
       const pos = findFreeSpot();
       state.balls.push({
         id: uuid(),
         x: pos.x, y: pos.y,
         name, class: cls, message: msg,
         image: pendingBallImage || null,
         saved: false
       });
       closeBallModal();
       renderBalls();
       markUnsaved();
       updateSaveButton();
       showToast('Шар создан! Перетащите его на ёлку и нажмите «Сохранить».');
     }
   });
   
   btnDeleteBall.addEventListener('click', () => {
     if (!isAdmin || !editingBallId) return;
     if (!confirm('Удалить этот шар?')) return;
   
     const idToDelete = editingBallId;
     deleteBallFromSheet(idToDelete);
   
     state.balls = state.balls.filter(b => b.id !== idToDelete);
     closeBallModal();
     renderBalls();
     updateSaveButton();
     showToast('Шар удалён ✅');
   });
   
   btnCloseModal.addEventListener('click', closeBallModal);
   ballModal.addEventListener('click', e => {
     if (e.target === ballModal) closeBallModal();
   });
   
   function findFreeSpot() {
     const candidates = [];
     for (let y = TREE_BOUNDS.top; y <= TREE_BOUNDS.bottom; y += 0.03) {
       for (let x = TREE_BOUNDS.left; x <= TREE_BOUNDS.right; x += 0.03) {
         candidates.push({ x, y });
       }
     }
     for (const c of candidates) {
       if (!isPointOnTree(c.x, c.y)) continue;
       if (!canPlaceBall(c.x, c.y)) continue;
       return c;
     }
     return { x: 0.5, y: 0.5 };
   }
   
   /* ============================================================
      8. ЗВЕЗДА
      ============================================================ */
   starEl.addEventListener('click', openViewStarModal);
   
   btnSaveStar.addEventListener('click', () => {
     state.star.title   = starTitle.value.trim();
     state.star.message = starMsg.value.trim();
     starModal.classList.add('hidden');
     renderStar();
     saveStarToSheet();
     hasUnsavedChanges = false;
     showToast('Звезда сохранена ✅');
   });
   
   btnCloseStar.addEventListener('click', () => starModal.classList.add('hidden'));
   starModal.addEventListener('click', e => {
     if (e.target === starModal) starModal.classList.add('hidden');
   });
   
   /* ============================================================
      9. АДМИН
      ============================================================ */
   btnAdminLogin.addEventListener('click', () => {
     const pwd = prompt('Введите пароль администратора:');
     if (pwd === null) return;
     if (pwd === ADMIN_PASSWORD) {
       isAdmin = true;
       document.body.classList.add('admin-mode');
       btnAdminLogin.classList.add('hidden');
       btnAdminLogout.classList.remove('hidden');
       btnSaveAll.classList.remove('hidden');
       btnSaveMyBall.classList.add('hidden');
       btnExportImage.classList.remove('hidden');
       btnExportPDF.classList.remove('hidden');
       renderBalls();
       showToast('Режим администратора включён');
     } else {
       showToast('Неверный пароль', 'error');
     }
   });
   
   btnAdminLogout.addEventListener('click', () => {
     isAdmin = false;
     document.body.classList.remove('admin-mode');
     btnAdminLogin.classList.remove('hidden');
     btnAdminLogout.classList.add('hidden');
     btnSaveAll.classList.add('hidden');
     btnExportImage.classList.add('hidden');
     btnExportPDF.classList.add('hidden');
     renderBalls();
     updateSaveButton();
     showToast('Вы вышли из режима администратора');
   });
   
   /* ============================================================
      10. СОХРАНЕНИЕ И ЭКСПОРТ
      ============================================================ */
   function markUnsaved() { hasUnsavedChanges = true; }
   
   function updateSaveButton() {
     if (isAdmin) {
       btnSaveMyBall.classList.add('hidden');
       return;
     }
     const hasUnsavedBalls = state.balls.some(b => !b.saved);
     btnSaveMyBall.classList.toggle('hidden', !hasUnsavedBalls);
   }
   
   btnSaveAll.addEventListener('click', saveAllToSheet);
   btnSaveMyBall.addEventListener('click', saveAllToSheet);
   btnCreateBall.addEventListener('click', openCreateBallModal);
   
   // Экспорт в PNG
   btnExportImage.addEventListener('click', () => {
     showToast('Готовим картинку...');
     document.body.classList.add('export-mode');
     
     html2canvas(document.querySelector('.scene'), {
       backgroundColor: null,
       scale: 2,
       useCORS: true
     }).then(canvas => {
       document.body.classList.remove('export-mode');
       const link = document.createElement('a');
       link.download = 'new-year-tree.png';
       link.href = canvas.toDataURL('image/png');
       link.click();
       showToast('Картинка сохранена ✅');
     }).catch(err => {
       document.body.classList.remove('export-mode');
       console.error(err);
       showToast('Ошибка при сохранении картинки', 'error');
     });
   });
   
   // Экспорт в PDF
   btnExportPDF.addEventListener('click', () => {
     showToast('Готовим PDF...');
     document.body.classList.add('export-mode');
     
     html2canvas(document.querySelector('.scene'), {
       backgroundColor: null,
       scale: 2,
       useCORS: true
     }).then(canvas => {
       document.body.classList.remove('export-mode');
       const { jsPDF } = window.jspdf;
       const pdf = new jsPDF({
         orientation: 'portrait',
         unit: 'px',
         format: [canvas.width, canvas.height]
       });
       const imgData = canvas.toDataURL('image/png');
       pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
       pdf.save('new-year-tree.pdf');
       showToast('PDF сохранён ✅');
     }).catch(err => {
       document.body.classList.remove('export-mode');
       console.error(err);
       showToast('Ошибка при сохранении PDF', 'error');
     });
   });
   
   window.addEventListener('beforeunload', e => {
     if (hasUnsavedChanges) {
       e.preventDefault();
       e.returnValue = '';
       return '';
     }
   });
   
   /* ============================================================
      11. СНЕГ
      ============================================================ */
   function createSnowLayer(canvas, opts) {
     const ctx = canvas.getContext('2d');
     let flakes = [];
   
     function resize() {
       canvas.width  = window.innerWidth;
       canvas.height = window.innerHeight;
     }
     function newFlake() {
       return {
         x: Math.random() * canvas.width,
         y: Math.random() * canvas.height,
         r: opts.minR + Math.random() * (opts.maxR - opts.minR),
         speed: opts.minSpeed + Math.random() * (opts.maxSpeed - opts.minSpeed),
         sway: Math.random() * Math.PI * 2,
         swayAmp: 0.3 + Math.random() * 0.7,
         opacity: opts.minOpacity + Math.random() * (opts.maxOpacity - opts.minOpacity)
       };
     }
     function init() {
       resize();
       flakes = [];
       const count = Math.floor(window.innerWidth / opts.density);
       for (let i = 0; i < count; i++) flakes.push(newFlake());
     }
     function loop() {
       ctx.clearRect(0, 0, canvas.width, canvas.height);
       flakes.forEach(f => {
         f.y += f.speed;
         f.sway += 0.02;
         f.x += Math.sin(f.sway) * f.swayAmp;
         if (f.y > canvas.height + 5) { f.y = -5; f.x = Math.random() * canvas.width; }
         if (f.x < -5) f.x = canvas.width + 5;
         if (f.x > canvas.width + 5) f.x = -5;
         ctx.beginPath();
         ctx.fillStyle = `rgba(255,255,255,${f.opacity})`;
         ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
         ctx.fill();
       });
       requestAnimationFrame(loop);
     }
     window.addEventListener('resize', init);
     init();
     loop();
   }
   
   createSnowLayer($('#snowBackCanvas'), {
     minR: 1, maxR: 2.5, minSpeed: 0.3, maxSpeed: 0.9,
     minOpacity: 0.3, maxOpacity: 0.6, density: 12
   });
   createSnowLayer($('#snowFrontCanvas'), {
     minR: 2, maxR: 4.5, minSpeed: 0.8, maxSpeed: 2.2,
     minOpacity: 0.5, maxOpacity: 0.9, density: 18
   });
   
   /* ============================================================
      12. НОЧНОЕ НЕБО
      ============================================================ */
   const starsCanvas = $('#starsCanvas');
   const starsCtx = starsCanvas.getContext('2d');
   let stars = [];
   
   function resizeStars() {
     starsCanvas.width  = window.innerWidth;
     starsCanvas.height = window.innerHeight;
   }
   function initStars() {
     resizeStars();
     stars = [];
     const count = Math.floor((window.innerWidth * window.innerHeight) / 9000);
     for (let i = 0; i < count; i++) {
       stars.push({
         x: Math.random() * starsCanvas.width,
         y: Math.random() * starsCanvas.height * 0.7,
         r: 0.4 + Math.random() * 1.4,
         phase: Math.random() * Math.PI * 2,
         speed: 0.01 + Math.random() * 0.03
       });
     }
   }
   function animateStars() {
     starsCtx.clearRect(0, 0, starsCanvas.width, starsCanvas.height);
     stars.forEach(s => {
       s.phase += s.speed;
       const alpha = 0.3 + (Math.sin(s.phase) * 0.5 + 0.5) * 0.7;
       starsCtx.beginPath();
       starsCtx.fillStyle = `rgba(255,255,255,${alpha})`;
       starsCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
       starsCtx.fill();
     });
     requestAnimationFrame(animateStars);
   }
   window.addEventListener('resize', initStars);
   initStars();
   animateStars();
   
   /* ============================================================
      13. ГИРЛЯНДЫ
      ============================================================ */
   const GARLAND_COLORS = ['#ff3b3b', '#ffd700', '#3bd4ff', '#3bff8c', '#c83bff', '#ff8c00'];
   
   function buildGarlands() {
     garlandsG.innerHTML = '';
   
     // Растянули первый ярус
     const tiers = [
       { y: 240,  x1: 370, x2: 500, sag: 16 }, 
       { y: 340,  x1: 360, x2: 520, sag: 18 },
       { y: 470,  x1: 310, x2: 560, sag: 22 },
       { y: 620,  x1: 260, x2: 610, sag: 28 },
       { y: 780,  x1: 210, x2: 660, sag: 32 },
       { y: 940,  x1: 160, x2: 720, sag: 36 }
     ];
   
     tiers.forEach((tier, ti) => {
       const bulbs = 8 + ti * 2;
       for (let i = 0; i <= bulbs; i++) {
         const t = i / bulbs;
         const x = tier.x1 + (tier.x2 - tier.x1) * t;
         const y = tier.y + Math.sin(t * Math.PI) * tier.sag;
   
         if (i < bulbs) {
           const t2 = (i + 1) / bulbs;
           const x2 = tier.x1 + (tier.x2 - tier.x1) * t2;
           const y2 = tier.y + Math.sin(t2 * Math.PI) * tier.sag;
           const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
           line.setAttribute('x1', x); line.setAttribute('y1', y);
           line.setAttribute('x2', x2); line.setAttribute('y2', y2);
           line.setAttribute('stroke', 'rgba(0,0,0,0.35)');
           line.setAttribute('stroke-width', '1.5');
           garlandsG.appendChild(line);
         }
   
         const color = GARLAND_COLORS[(i + ti) % GARLAND_COLORS.length];
         const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
         g.setAttribute('class', 'garland-lamp');
         g.style.animationDelay = `${(i * 0.13 + ti * 0.3) % 1.8}s`;
   
         const glow = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
         glow.setAttribute('cx', x); glow.setAttribute('cy', y);
         glow.setAttribute('r', 9); glow.setAttribute('fill', color);
         glow.setAttribute('opacity', 0.35);
         g.appendChild(glow);
   
         const bulb = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
         bulb.setAttribute('cx', x); bulb.setAttribute('cy', y);
         bulb.setAttribute('r', 4); bulb.setAttribute('fill', color);
         bulb.setAttribute('stroke', '#fff'); bulb.setAttribute('stroke-width', '1');
         g.appendChild(bulb);
   
         garlandsG.appendChild(g);
       }
     });
   }
   
   /* ============================================================
      14. СТАРТ
      ============================================================ */
   async function init() {
     resizeTinselCanvas();
     buildGarlands();
   
     showToast('Загрузка данных…');
   
     const loaded = await loadStateFromSheet();
     if (loaded) {
       state.balls = loaded.balls;
       state.star  = loaded.star;
     } else {
       state.balls = [];
     }
   
     renderAll();
     hasUnsavedChanges = false;
     updateSaveButton();
   }
   
   init();