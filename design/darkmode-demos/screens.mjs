/* 10 Ultra-Detailed Check IN Love Pages for Dark Mode Evaluation */
import { ic, PHOTOS } from './assets.mjs';

function venueChip(brandUri, name, fallbackBg, initials) {
  const logo = brandUri
    ? `<img class="vn-venue__img" src="${brandUri}" alt="" width="20" height="20"/>`
    : `<span class="vn-venue__fallback" style="background:${fallbackBg}">${initials}</span>`;
  return `<span class="vn-venue">${logo}<span>${name}</span></span>`;
}

function heartSwitch(checked = false, label = '') {
  return `<button type="button" class="c-switch" role="switch" aria-checked="${checked}" aria-label="${label}" data-toggle-switch>
    <span class="c-switch__track">
      <span class="c-switch__thumb">${ic('heart', 'ic-13')}</span>
    </span>
  </button>`;
}

function downloadPill(label = 'Tải APK mới', compact = false) {
  return `<button type="button" class="c-dl-pill${compact ? ' is-compact' : ''}" data-dl-demo>
    <span class="c-dl-pill__circle">${ic('download', 'ic-18')}</span>
    <span class="c-dl-pill__title">${label}</span>
  </button>`;
}

function statusBar() {
  return `<div class="m-status">
    <span>21:48</span>
    <span class="m-status__right">5G · 92%</span>
  </div>`;
}

function bottomNav(active) {
  const item = (key, iconName, label, badge = '') => `
    <button type="button" class="c-nav__item${active === key ? ' is-active' : ''}">
      ${ic(iconName, 'ic-22')}
      <span>${label}</span>
      ${badge ? `<i class="c-nav__badge">${badge}</i>` : ''}
    </button>`;
  return `<nav class="c-nav" aria-label="Điều hướng">
    <div class="c-nav__bar">
      ${item('home', 'home', 'Trang chủ')}
      ${item('memories', 'memories', 'Kỷ niệm')}
      <button type="button" class="c-nav__fab${active === 'checkin' ? ' is-active' : ''}" aria-label="Check-in">
        ${ic('plus', 'ic-24')}
      </button>
      ${item('messages', 'chat', 'Tin nhắn', '3')}
      ${item('profile', 'profile', 'Hồ sơ')}
    </div>
  </nav>`;
}

export function buildAllScreens(vn) {
  return [
    /* ── PAGE 1: HOME (/app/home) ─────────────────────────────────── */
    {
      id: 'home',
      group: 'core',
      route: '/app/home',
      title: '1. Trang chủ (Home)',
      desc: 'Topbar Flame C · Hero cặp đôi · Polaroid 1:1 + huy hiệu quán · Trả lời nhanh · Nhật ký hôm nay',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-home-topbar">
            <div class="p-home-brand">
              <div class="p-home-streak">${ic('streak', 'ic-16')}<span>14 ngày</span></div>
              <span class="p-home-days-sub">428 ngày bên nhau</span>
            </div>
            <div class="p-home-actions">
              <button type="button" class="c-icon-btn" aria-label="Đổi giao diện">${ic('sun', 'ic-18')}</button>
              <button type="button" class="c-icon-btn" aria-label="Làm mới">${ic('refresh', 'ic-18')}</button>
            </div>
          </header>

          <section class="p-home-hero">
            <div class="p-home-hero__row">
              <div>
                <span class="eyebrow-accent">Không gian hai đứa</span>
                <h2 class="p-home-hero__title">Ngày thứ <em>428</em></h2>
              </div>
              <div class="av-pair">
                <span class="av av-l">L</span>
                <span class="av av-m"><span class="av-online"></span>M</span>
              </div>
            </div>
            <div class="p-home-hero__ctas">
              <button type="button" class="c-btn c-btn--primary c-btn--sm">${ic('lens', 'ic-16')}<span>Gửi khoảnh khắc</span></button>
              <button type="button" class="c-btn c-btn--secondary c-btn--sm">${ic('chat', 'ic-16')}<span>Nhắn tin</span></button>
            </div>
          </section>

          <div class="p-home-push">
            <div class="p-home-push__lead">
              <span class="p-home-push__ic">${ic('bell', 'ic-18')}</span>
              <div>
                <strong>Bật thông báo tức thì</strong>
                <span>Báo ngay khi Minh gửi ảnh hoặc nhắn tin.</span>
              </div>
            </div>
            <button type="button" class="c-btn c-btn--primary c-btn--xs">Bật</button>
          </div>

          <div class="sec-head">
            <h3>Từ <em>Minh</em></h3>
            <span class="sec-sub">Vừa cập nhật</span>
          </div>

          <article class="p-polaroid">
            <div class="p-polaroid__media">
              <img src="${PHOTOS.cafeSunset}" alt="Chiều hoàng hôn quán cafe"/>
              <span class="p-polaroid__foil-tag">${ic('sparkle', 'ic-12')} Đã cào lớp phủ</span>
            </div>
            <div class="p-polaroid__bar">
              <p class="p-polaroid__cap">Chiều nay trời đẹp quá, giữ cho em một ly bạc xỉu ít đá nè ☕✨</p>
              <div class="p-polaroid__meta-row">
                <span class="p-polaroid__meta">Minh · 12 phút trước</span>
                ${venueChip(vn.brands.highlands, 'Highlands Coffee', '#8f1d2c', 'HL')}
              </div>
            </div>
          </article>

          <div class="p-inline-composer">
            <input type="text" placeholder="Nhắn gì đó..." value="" readonly/>
            <button type="button" class="p-inline-btn" aria-label="Thả cảm xúc">${ic('smile-plus', 'ic-18')}</button>
            <button type="button" class="p-send-plane" aria-label="Gửi">${ic('send', 'ic-16')}</button>
          </div>

          <div class="c-reaction-tray">
            <button type="button" class="c-react-pill is-mine" data-react-chip>❤️ <span>2</span></button>
            <button type="button" class="c-react-pill" data-react-chip>🥹 <span>1</span></button>
            <button type="button" class="c-react-pill" data-react-chip>🔥 <span>1</span></button>
          </div>

          <div class="p-journey-banner">
            <div class="p-journey-banner__lead">
              <span class="p-journey-banner__ic">${ic('map', 'ic-20')}</span>
              <div>
                <strong>Bản đồ hẹn hò &amp; Điều ước</strong>
                <span>7 nơi đã đi · 5 nơi muốn đến cùng nhau</span>
              </div>
            </div>
            ${ic('chevron', 'ic-18')}
          </div>

          <div class="sec-head" style="margin-top:14px">
            <div>
              <span class="eyebrow">Nhật ký hôm nay</span>
              <h3 style="margin-top:2px">Ảnh hai đứa đã gửi</h3>
            </div>
          </div>

          <article class="p-recent-card">
            <img class="p-recent-card__thumb" src="${PHOTOS.cozyMatcha}" alt="Matcha latte"/>
            <div class="p-recent-card__body">
              <div class="p-recent-card__top"><strong>Linh</strong><span>09:15</span></div>
              <p>Sáng nay tự pha matcha có hình trái tim tặng anh nè 💚</p>
              ${venueChip(vn.brands.katinat, 'Katinat Saigon', '#1d3c52', 'KT')}
            </div>
          </article>
        </div>
        ${bottomNav('home')}
      </div>`,
    },

    /* ── PAGE 2: MEMORIES (/app/memories) ─────────────────────────── */
    {
      id: 'memories',
      group: 'core',
      route: '/app/memories',
      title: '2. Kỷ niệm & Album (Memories)',
      desc: 'Thanh lọc 1 dòng · Chip Album kèm icon địa danh vnlogos · Lưới ảnh Polaroid 2 cột',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-page-head">
            <div>
              <h1>Kỷ niệm hai đứa</h1>
              <p>718 khoảnh khắc đã lưu trữ an toàn</p>
            </div>
            <div class="p-page-head__acts">
              <button type="button" class="c-btn c-btn--secondary c-btn--xs">Chọn ảnh</button>
              <button type="button" class="c-icon-btn" aria-label="Làm mới">${ic('refresh', 'ic-18')}</button>
            </div>
          </header>

          <div class="c-seg" data-seg-group>
            <button type="button" class="c-seg__btn is-active">Tất cả</button>
            <button type="button" class="c-seg__btn">Người ấy</button>
            <button type="button" class="c-seg__btn">Của mình</button>
          </div>

          <div class="p-album-strip">
            <button type="button" class="p-album-chip is-active">Tất cả</button>
            <button type="button" class="p-album-chip">${vn.lines.daLat}<span>Đà Lạt 12/25</span><em>24</em></button>
            <button type="button" class="p-album-chip">${vn.lines.hoiAn}<span>Hội An</span><em>18</em></button>
            <button type="button" class="p-album-chip p-album-chip--add">+ Tạo album</button>
          </div>

          <div class="p-mem-month">Tháng 12, 2026</div>

          <div class="p-mem-grid">
            <article class="p-mem-tile">
              <div class="p-mem-tile__img">
                <img src="${PHOTOS.hoiAnLanterns}" alt="Phố cổ Hội An"/>
                <span class="p-mem-tile__stamp">20:14 · 04/12</span>
                <span class="p-mem-tile__reacts">❤️ 3</span>
              </div>
              <div class="p-mem-tile__foot">
                <p>Thả hoa đăng sông Hoài ước mãi bên nhau</p>
                ${venueChip(vn.brands.congCaPhe, 'Cộng Cà Phê', '#3a4a2b', 'CC')}
              </div>
            </article>

            <article class="p-mem-tile">
              <div class="p-mem-tile__img">
                <img src="${PHOTOS.daLatPine}" alt="Đà Lạt sương sớm"/>
                <span class="p-mem-tile__stamp">06:40 · 03/12</span>
                <span class="p-mem-tile__reacts">🥹 2</span>
              </div>
              <div class="p-mem-tile__foot">
                <p>Săn mây sáng sớm 14 độ ở đồi thông</p>
                <span class="p-mem-tile__owner">Linh · 2 bình luận</span>
              </div>
            </article>

            <article class="p-mem-tile">
              <div class="p-mem-tile__img">
                <img src="${PHOTOS.cinemaNight}" alt="Xem phim đêm"/>
                <span class="p-mem-tile__stamp">22:30 · 01/12</span>
                <span class="p-mem-tile__reacts">🍿 2</span>
              </div>
              <div class="p-mem-tile__foot">
                <p>Suất chiếu muộn chỉ có hai đứa</p>
                ${venueChip(vn.brands.cgv, 'CGV Cinemas', '#b91c1c', 'CG')}
              </div>
            </article>

            <article class="p-mem-tile">
              <div class="p-mem-tile__img">
                <img src="${PHOTOS.beachDusk}" alt="Hoàng hôn biển"/>
                <span class="p-mem-tile__stamp">17:52 · 28/11</span>
                <span class="p-mem-tile__reacts">❤️ 4</span>
              </div>
              <div class="p-mem-tile__foot">
                <p>Hoàng hôn màu cam hồng đẹp xỉu luôn</p>
                ${venueChip(vn.brands.phucLong, 'Phúc Long', '#13533a', 'PL')}
              </div>
            </article>
          </div>

          <div class="p-mem-viewer-mini">
            <div class="p-mem-viewer-mini__top">
              <span class="eyebrow">Xem nhanh Polaroid Cover</span>
              <button type="button" class="p-mem-viewer-mini__btn">${ic('gallery', 'ic-14')}<span>Thêm vào album</span></button>
            </div>
            <div class="p-mem-viewer-mini__row">
              <img src="${PHOTOS.cafeSunset}" alt="Preview"/>
              <div>
                <strong>Chiều hoàng hôn quán quen</strong>
                <span>Hỗ trợ nền tối đồng bộ · Lưu ảnh 1 chạm</span>
                <div style="margin-top:8px">${downloadPill('Lưu ảnh', true)}</div>
              </div>
            </div>
          </div>
        </div>
        ${bottomNav('memories')}
      </div>`,
    },

    /* ── PAGE 3: CHECK-IN (/app/checkin) ──────────────────────────── */
    {
      id: 'checkin',
      group: 'core',
      route: '/app/checkin',
      title: '3. Gửi khoảnh khắc (Check-in)',
      desc: 'Tabs Ảnh/Chữ/Ngẫu nhiên · Khung Polaroid · Gắn thẻ Đang ở đâu? · Heart Toggle Love Foil',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-page-head">
            <div>
              <h1>Gửi khoảnh khắc</h1>
              <p>Chia sẻ điều nhỏ bé hôm nay cùng Minh</p>
            </div>
          </header>

          <div class="c-seg" data-seg-group>
            <button type="button" class="c-seg__btn is-active">${ic('camera', 'ic-14')}<span>Ảnh</span></button>
            <button type="button" class="c-seg__btn">${ic('edit', 'ic-14')}<span>Chữ</span></button>
            <button type="button" class="c-seg__btn">${ic('dice', 'ic-14')}<span>Ngẫu nhiên</span></button>
          </div>

          <div class="p-card">
            <div class="p-checkin-photo">
              <img src="${PHOTOS.cafeSunset}" alt="Ảnh sắp gửi"/>
              <div class="p-checkin-photo__acts">
                <button type="button" class="c-pill-glass">${ic('camera', 'ic-14')}<span>Chụp lại</span></button>
                <button type="button" class="c-pill-glass">${ic('gallery', 'ic-14')}<span>Đổi ảnh</span></button>
              </div>
            </div>

            <div class="c-field" style="margin-top:12px">
              <label class="c-field__label">Lời nhắn kèm theo</label>
              <input type="text" class="c-input" value="Ngồi The Coffee House đợi anh tan làm ☕💛" readonly/>
            </div>

            <div class="p-quick-chips">
              <span class="p-qchip is-on">Đang nhớ cậu</span>
              <span class="p-qchip">Đi ăn ngon</span>
              <span class="p-qchip">Hôm nay vui quá</span>
              <span class="p-qchip">Cố lên nhé</span>
            </div>

            <div class="p-venue-box">
              <div class="p-venue-box__head">
                <span class="p-venue-box__title">${ic('map', 'ic-15')}<span>Đang ở đâu?</span></span>
                <span class="p-venue-box__badge">Gợi ý tự động</span>
              </div>
              <div class="p-venue-suggest">
                ${venueChip(vn.brands.theCoffeeHouse, 'The Coffee House', '#d97706', 'TC')}
                <button type="button" class="c-btn c-btn--primary c-btn--xs">Gắn thẻ</button>
              </div>
              <div class="p-venue-cats">
                <span class="p-vcat is-active">Cà phê</span>
                <span class="p-vcat">Trà sữa</span>
                <span class="p-vcat">Ăn uống</span>
                <span class="p-vcat">Rạp phim</span>
              </div>
              <div class="p-venue-list">
                <span class="p-vitem is-picked">${venueChip(vn.brands.highlands, 'Highlands', '#8f1d2c', 'HL')}</span>
                <span class="p-vitem">${venueChip(vn.brands.congCaPhe, 'Cộng Cà Phê', '#3a4a2b', 'CC')}</span>
                <span class="p-vitem">${venueChip(vn.brands.katinat, 'Katinat', '#1d3c52', 'KT')}</span>
              </div>
            </div>

            <div class="p-foil-box">
              <div class="p-foil-box__row">
                <div>
                  <strong>Lớp phủ cào Love Foil ✨</strong>
                  <span>Người ấy cần cào màn hình để mở khoảnh khắc</span>
                </div>
                ${heartSwitch(true, 'Bật lớp phủ cào Love Foil')}
              </div>
              <input type="text" class="c-input c-input--sm" placeholder="Lời nhắn hiển thị trước khi cào" value="Cào nhẹ xem bất ngờ chiều nay nhé!" readonly/>
            </div>

            <button type="button" class="c-btn c-btn--primary c-btn--lg c-btn--block" style="margin-top:12px">
              ${ic('send', 'ic-18')}<span>Gửi ngay cho người ấy</span>
            </button>
          </div>
        </div>
        ${bottomNav('checkin')}
      </div>`,
    },

    /* ── PAGE 4: MESSAGES (/app/messages) ─────────────────────────── */
    {
      id: 'messages',
      group: 'core',
      route: '/app/messages',
      title: '4. Tin nhắn (Chat MIX)',
      desc: 'Header kính · Bong bóng Sticker viền mực · Quote trả lời · Sticker Món ngon VN · Glass Composer',
      html: `<div class="phone-shell">
        ${statusBar()}
        <header class="p-chat-head">
          <button type="button" class="c-icon-btn c-icon-btn--sm" aria-label="Quay lại">${ic('back', 'ic-18')}</button>
          <span class="av av-m av--sm"><span class="av-online"></span>M</span>
          <div class="p-chat-head__info">
            <strong>Minh</strong>
            <span class="p-chat-online">Đang hoạt động</span>
          </div>
          <button type="button" class="c-icon-btn c-icon-btn--sm" aria-label="Hình nền">${ic('palette', 'ic-16')}</button>
          <button type="button" class="c-icon-btn c-icon-btn--sm" aria-label="Tìm kiếm">${ic('search', 'ic-16')}</button>
        </header>

        <div class="m-scroll p-chat-thread">
          <span class="p-day-chip">Hôm nay · 21:30</span>

          <div class="b-row">
            <div class="b-bubble b-them b-first"><p>Em xong việc chưa? Trời tối se lạnh rồi đó</p></div>
          </div>
          <div class="b-row">
            <div class="b-bubble b-them b-last"><p>Tối nay đi ăn phở hay bún chả không? 🍜</p></div>
          </div>

          <div class="b-row is-me">
            <div class="b-bubble b-me b-first">
              <div class="b-quote">${ic('reply', 'ic-13')}<span>Tối nay đi ăn phở hay bún chả không?</span></div>
              <p>Đi ăn phở bò tái nạm đi anh, thèm quá trời luôn 🥹</p>
            </div>
          </div>
          <div class="b-row is-me">
            <div class="b-bubble b-me b-last">
              <p>10 phút nữa em xuống nhà nha!</p>
              <span class="b-meta">21:44 ${ic('check2', 'ic-14 b-seen')}</span>
            </div>
          </div>

          <div class="b-row">
            <div class="b-sticker-wrap">
              <img src="${vn.dishes.phoBoSeal}" alt="Sticker Phở bò Hà Nội" width="112" height="112"/>
              <span class="b-react-badge">❤️</span>
            </div>
          </div>

          <div class="b-row is-me">
            <div class="b-photo-bubble">
              <img src="${PHOTOS.hoiAnLanterns}" alt="Ảnh gửi trong chat"/>
              <p>Màu nền tối mới nhìn ảnh cực êm mắt luôn ✨</p>
              <span class="b-meta">21:47 ${ic('check2', 'ic-14 b-seen')}</span>
            </div>
          </div>

          <div class="b-typing"><i></i><i></i><i></i></div>

          <div class="p-sticker-drawer">
            <div class="p-sticker-drawer__tabs">
              <span class="p-stab">Gần đây</span>
              <span class="p-stab is-active">Món ngon VN</span>
              <span class="p-stab">Yêu thương</span>
            </div>
            <div class="p-sticker-drawer__filters">
              <span class="p-sfilt is-active">Tất cả (36)</span>
              <span class="p-sfilt">Bắc</span>
              <span class="p-sfilt">Trung</span>
              <span class="p-sfilt">Nam</span>
            </div>
            <div class="p-sticker-grid">
              <div class="p-sticker-cell"><img src="${vn.dishes.phoBoSeal}" alt="Phở bò"/><span>Phở bò</span></div>
              <div class="p-sticker-cell"><img src="${vn.dishes.banhMiSeal}" alt="Bánh mì"/><span>Bánh mì</span></div>
              <div class="p-sticker-cell"><img src="${vn.dishes.bunBoHueSeal}" alt="Bún bò Huế"/><span>Bún bò Huế</span></div>
              <div class="p-sticker-cell"><img src="${vn.dishes.comTamSeal}" alt="Cơm tấm"/><span>Cơm tấm</span></div>
            </div>
          </div>
        </div>

        <div class="p-chat-composer">
          <button type="button" class="p-comp-ic" aria-label="Đính kèm">${ic('attach', 'ic-18')}</button>
          <button type="button" class="p-comp-ic is-active" aria-label="Sticker">${ic('sticker', 'ic-18')}</button>
          <div class="p-comp-field">Nhắn cho Minh…</div>
          <button type="button" class="p-send-plane" aria-label="Gửi">${ic('send', 'ic-16')}</button>
        </div>
      </div>`,
    },

    /* ── PAGE 5: LOVE JOURNEY (/app/journey) ──────────────────────── */
    {
      id: 'journey',
      group: 'extended',
      route: '/app/journey',
      title: '5. Hành trình yêu (Love Journey)',
      desc: 'Bản đồ đêm Việt Nam + QĐ Hoàng Sa/Trường Sa · Thống kê · Thẻ địa danh vnlogos',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-page-head">
            <div>
              <h1>Hành trình yêu</h1>
              <p>Bản đồ kỷ niệm &amp; danh sách điều ước</p>
            </div>
            <button type="button" class="c-btn c-btn--primary c-btn--xs">+ Thêm điểm đến</button>
          </header>

          <div class="p-jstats">
            <div class="p-jstat"><strong>7</strong><span>Đã đi</span></div>
            <div class="p-jstat"><strong>5</strong><span>Muốn đi</span></div>
            <div class="p-jstat is-gold"><strong>9/15</strong><span>Điều ước</span></div>
          </div>

          <div class="c-seg" data-seg-group>
            <button type="button" class="c-seg__btn is-active">Bản đồ &amp; Điểm đến</button>
            <button type="button" class="c-seg__btn">Điều ước (15)</button>
          </div>

          <div class="p-map-box">
            <svg viewBox="0 0 340 220" class="p-map-svg" aria-label="Bản đồ Việt Nam">
              <rect width="340" height="220" fill="var(--map-sea)"/>
              <path d="M0 55 H340 M0 110 H340 M0 165 H340 M85 0 V220 M170 0 V220 M255 0 V220" stroke="var(--map-grid)" stroke-width="1"/>
              <path d="M98 22 C112 18 134 26 144 42 C152 54 138 68 144 82 C150 96 174 114 180 132 C186 150 176 172 158 184 C144 192 126 198 118 190 C112 182 124 166 130 152 C136 136 122 114 112 96 C100 74 84 58 88 38 Z" fill="var(--map-land)" stroke="var(--border-strong)" stroke-width="1.4"/>
              <circle cx="122" cy="46" r="5" fill="var(--accent-500)"/>
              <circle cx="122" cy="46" r="10" fill="var(--accent-500)" opacity="0.22"/>
              <circle cx="158" cy="116" r="5" fill="var(--accent-500)"/>
              <circle cx="158" cy="116" r="10" fill="var(--accent-500)" opacity="0.22"/>
              <circle cx="164" cy="154" r="5" fill="var(--gold-ink)"/>
              <circle cx="114" cy="186" r="4.5" fill="var(--color-info)"/>
              <text x="134" y="49" fill="var(--ink-1)" font-size="9.5" font-weight="600">Hà Nội</text>
              <text x="170" y="119" fill="var(--ink-1)" font-size="9.5" font-weight="600">Hội An</text>
              <text x="176" y="157" fill="var(--gold-ink)" font-size="9.5" font-weight="600">Đà Lạt</text>
              <text x="228" y="96" fill="var(--ink-2)" font-size="8.5" font-weight="600">QĐ. Hoàng Sa</text>
              <text x="234" y="106" fill="var(--ink-3)" font-size="7">Đà Nẵng · Việt Nam</text>
              <text x="218" y="136" fill="var(--ink-3)" font-size="8" font-style="italic">Biển Đông</text>
              <text x="228" y="176" fill="var(--ink-2)" font-size="8.5" font-weight="600">QĐ. Trường Sa</text>
              <text x="234" y="186" fill="var(--ink-3)" font-size="7">Khánh Hòa · Việt Nam</text>
            </svg>
            <div class="p-map-legend">
              <span><i style="background:var(--accent-500)"></i>Đã đi</span>
              <span><i style="background:var(--gold-ink)"></i>Sắp tới</span>
              <span><i style="background:var(--color-info)"></i>Muốn đi</span>
            </div>
          </div>

          <div class="p-place-list">
            <article class="p-place-card">
              <span class="p-place-card__ic">${vn.lines.daLat}</span>
              <div class="p-place-card__body">
                <div class="p-place-card__top"><strong>Đà Lạt</strong><span class="c-badge c-badge--ok">Đã đi</span></div>
                <p>Đêm Giáng sinh se lạnh ngồi bên lẩu bò ấm nóng</p>
                <div class="p-place-card__meta"><span>Miền Trung</span><span>·</span><span>24/12/2025</span><span>·</span><span class="acc-txt">Album 24 ảnh</span></div>
              </div>
            </article>

            <article class="p-place-card">
              <span class="p-place-card__ic">${vn.lines.hoiAn}</span>
              <div class="p-place-card__body">
                <div class="p-place-card__top"><strong>Hội An</strong><span class="c-badge c-badge--ok">Đã đi</span></div>
                <p>Thả hoa đăng trên sông Hoài gửi gắm ước nguyện</p>
                <div class="p-place-card__meta"><span>Miền Trung</span><span>·</span><span>16/01/2026</span><span>·</span><span class="acc-txt">Album 18 ảnh</span></div>
              </div>
            </article>

            <article class="p-place-card">
              <span class="p-place-card__ic">${vn.lines.haLong}</span>
              <div class="p-place-card__body">
                <div class="p-place-card__top"><strong>Vịnh Hạ Long</strong><span class="c-badge c-badge--gold">Muốn đi</span></div>
                <p>Đi du thuyền ngắm hoàng hôn buông xuống vịnh</p>
                <div class="p-place-card__meta"><span>Miền Bắc</span><span>·</span><span>Dự định hè 2027</span></div>
              </div>
            </article>
          </div>
        </div>
        ${bottomNav('memories')}
      </div>`,
    },

    /* ── PAGE 6: RANDOM (/app/random) ─────────────────────────────── */
    {
      id: 'random',
      group: 'extended',
      route: '/app/random',
      title: '6. Hộp bất ngờ (Random)',
      desc: '6 ô chủ đề vuông 1:1 · Nút rút sticker · Thẻ món ngon Việt Nam (vnlogos) + Quê hương',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-sec-head">
            <button type="button" class="c-icon-btn c-icon-btn--sm">${ic('back', 'ic-18')}</button>
            <div>
              <span class="eyebrow">Hộp bất ngờ</span>
              <h1>Thử chút điều mới</h1>
              <p>Để vũ trụ chọn giúp hoạt động cho hai đứa hôm nay</p>
            </div>
          </header>

          <div class="p-rand-grid">
            <button type="button" class="p-rand-tile">${ic('dice', 'ic-20')}<span>Bất kỳ</span></button>
            <button type="button" class="p-rand-tile">${ic('help', 'ic-20')}<span>Câu hỏi tình yêu</span><small>Rút 8 lần</small></button>
            <button type="button" class="p-rand-tile">${ic('camera', 'ic-20')}<span>Thử thách ảnh</span><small>Rút 5 lần</small></button>
            <button type="button" class="p-rand-tile">${ic('calendar', 'ic-20')}<span>Hôm nay của bạn</span><small>Rút 3 lần</small></button>
            <button type="button" class="p-rand-tile is-selected">${ic('gift', 'ic-20')}<span>Ăn gì hôm nay?</span><small>Rút 19 lần</small></button>
            <button type="button" class="p-rand-tile">${ic('sparkle', 'ic-20')}<span>Vũ trụ nói gì</span><small>Rút 6 lần</small></button>
          </div>

          <button type="button" class="c-btn c-btn--sticker c-btn--lg c-btn--block" style="margin:12px 0">
            ${ic('dice', 'ic-18')}<span>Rút thẻ ngẫu nhiên</span>
          </button>

          <article class="p-rand-result">
            <span class="c-badge c-badge--gold">Chủ đề · Món ăn</span>
            <div class="p-rand-dish">
              <img src="${vn.dishes.bunCha}" alt="Bún chả Hà Nội" width="96" height="96"/>
            </div>
            <span class="p-rand-origin">${ic('map', 'ic-14')}<span>Quê: Hà Nội</span></span>
            <h2>Bún chả nướng than hoa</h2>
            <p>Thịt nướng cháy cạnh thơm lừng chấm nước mắm chua ngọt đu đủ giòn, thêm nem cua bể là hết nước chấm!</p>
            <div class="p-rand-acts">
              <button type="button" class="c-btn c-btn--secondary c-btn--sm">${ic('refresh', 'ic-15')}<span>Rút lại</span></button>
              <button type="button" class="c-btn c-btn--primary c-btn--sm">${ic('camera', 'ic-15')}<span>Check-in ngay</span></button>
            </div>
          </article>

          <div class="sec-head" style="margin-top:14px"><span class="eyebrow">Những thẻ vừa rút</span></div>
          <div class="c-list-group">
            <div class="c-list-row">
              <img class="p-hist-dish" src="${vn.dishes.caPheTrungSeal}" alt="Cà phê trứng"/>
              <div class="c-list-row__body"><strong>Cà phê trứng phố cổ</strong><span>Quê: Hà Nội · Hôm qua</span></div>
              ${ic('chevron', 'ic-16')}
            </div>
            <div class="c-list-row">
              <img class="p-hist-dish" src="${vn.dishes.caPheSuaDaSeal}" alt="Cà phê sữa đá"/>
              <div class="c-list-row__body"><strong>Cà phê sữa đá vỉa hè</strong><span>Quê: Sài Gòn · 3 ngày trước</span></div>
              ${ic('chevron', 'ic-16')}
            </div>
          </div>
        </div>
        ${bottomNav('checkin')}
      </div>`,
    },

    /* ── PAGE 7: SECRET CARDS STUDIO (/app/cards) ─────────────────── */
    {
      id: 'cards',
      group: 'extended',
      route: '/app/cards',
      title: '7. Hộp thiệp bí mật (Cards Studio)',
      desc: 'Đếm ngược ngày lễ · Bộ 3 lá bài xòe quạt 3D (Fan Deck) · Album thiệp & Download Pill',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-sec-head">
            <button type="button" class="c-icon-btn c-icon-btn--sm">${ic('back', 'ic-18')}</button>
            <div>
              <h1>Hộp thiệp bí mật</h1>
              <p>Lưu giữ thiệp kỷ niệm &amp; chuẩn bị bất ngờ cho Minh</p>
            </div>
          </header>

          <div class="c-seg" data-seg-group>
            <button type="button" class="c-seg__btn">Album đã nhận</button>
            <button type="button" class="c-seg__btn is-active">Xưởng tặng Minh</button>
          </div>

          <section class="p-countdown">
            <div>
              <span class="eyebrow-accent">Đếm ngược ngày đặc biệt</span>
              <strong>Kỷ niệm 500 ngày yêu nhau</strong>
            </div>
            <span class="p-countdown__pill">Còn 12 ngày</span>
          </section>

          <section class="p-fan-stage">
            <div class="p-fan-head">
              <strong>Bộ bài mẫu thiệp nghệ thuật</strong>
              <span>Chạm vào 1 lá để rút bài lên, bấm xác nhận để chọn</span>
            </div>
            <div class="p-fan-tabs">
              <span class="p-ftab is-active">Lãng Mạn</span>
              <span class="p-ftab">Lễ &amp; Sắc Việt</span>
              <span class="p-ftab">Tinh Vân</span>
            </div>
            <div class="p-fan-hand">
              <button type="button" class="p-fcard slot-0" data-fan-card style="background:linear-gradient(150deg,#6e1f44,#b8295c 54%,#f2789f)">
                <span class="p-fcard__b">Cổ điển</span>
                <div><b>Hồng Nhung</b><small>Thơ tình viết tay</small></div>
              </button>
              <button type="button" class="p-fcard slot-1 is-lifted" data-fan-card style="background:linear-gradient(150deg,#2d1c47,#8e2d68 54%,#f7b267)">
                <span class="p-fcard__b">Nổi bật</span>
                <div><b>Hoàng Hôn Vàng</b><small>Lớp phủ cào ánh kim</small></div>
              </button>
              <button type="button" class="p-fcard slot-2" data-fan-card style="background:linear-gradient(150deg,#162a45,#2d5b88 54%,#8ecae6)">
                <span class="p-fcard__b">Mơ mộng</span>
                <div><b>Đêm Ngàn Sao</b><small>Ánh trăng êm dịu</small></div>
              </button>
            </div>
            <div class="p-fan-confirm">
              <button type="button" class="c-btn c-btn--primary c-btn--sm">Xác nhận chọn "Hoàng Hôn Vàng"</button>
            </div>
          </section>

          <div class="sec-head" style="margin-top:12px"><h3>Thiệp đã mở khóa</h3><span class="sec-sub">3 tấm</span></div>
          <div class="p-album-cards">
            <div class="p-acard" style="background:linear-gradient(145deg,#8f1d4b,#d93870 55%,#ff8fab)">
              <span class="p-acard__d">20/10/2026</span>
              <strong>Gửi bông hoa nhỏ</strong>
              <small>Ngày Phụ Nữ VN</small>
            </div>
            <div class="p-acard" style="background:linear-gradient(145deg,#1d2d50,#3d4d82 55%,#9d8df1)">
              <span class="p-acard__d">24/09/2026</span>
              <strong>Tròn 1 năm bên nhau</strong>
              <small>Kỷ niệm ngày yêu</small>
            </div>
          </div>

          <div class="p-dl-row">
            ${downloadPill('Lưu ảnh thiệp PNG')}
          </div>
        </div>
        ${bottomNav('profile')}
      </div>`,
    },

    /* ── PAGE 8: PROFILE (/app/profile) ───────────────────────────── */
    {
      id: 'profile',
      group: 'core',
      route: '/app/profile',
      title: '8. Hồ sơ hai đứa (Profile)',
      desc: 'Hero couple card · Chế độ Sáng/Tối · 8 màu nhấn · Heart Switch · APK Download Pill',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll has-nav">
          <header class="p-page-head">
            <div>
              <h1>Hồ sơ hai đứa</h1>
              <p>Thông tin, giao diện và kỷ niệm của hai đứa</p>
            </div>
          </header>

          <section class="p-prof-hero">
            <div class="p-prof-avs">
              <div class="p-prof-av"><span>L</span><i>${ic('camera', 'ic-12')}</i></div>
              <span class="p-prof-heart">${ic('heart', 'ic-22')}</span>
              <div class="p-prof-av is-p"><span>M</span><i>${ic('camera', 'ic-12')}</i></div>
            </div>
            <h2 class="p-prof-names">Linh &amp; Minh</h2>
            <div class="p-prof-pills">
              <div class="p-stat-pill">${ic('anniversary', 'ic-14')}<strong>23 tuổi</strong></div>
              <div class="p-stat-pill is-gold"><span>${ic('streak', 'ic-14')} Chuỗi ngày</span><strong>14 ngày</strong></div>
              <div class="p-stat-pill">${ic('anniversary', 'ic-14')}<strong>24 tuổi</strong></div>
            </div>
            <div class="p-prof-days">
              <strong>428</strong>
              <span>ngày bên nhau</span>
              <small>Từ 24/09/2025</small>
            </div>
            <button type="button" class="p-code-bar">
              <span>Couple Code</span><code>LOVE-428</code>${ic('copy', 'ic-15')}
            </button>
          </section>

          <span class="p-sec-label">Giao diện &amp; Trải nghiệm</span>
          <div class="p-card p-card--tight">
            <div class="p-pref-row">
              <strong>Chế độ nền</strong>
              <div class="c-seg c-seg--mini" data-seg-group>
                <button type="button" class="c-seg__btn">Sáng</button>
                <button type="button" class="c-seg__btn is-active">Tối</button>
                <button type="button" class="c-seg__btn">Hệ thống</button>
              </div>
            </div>
            <div class="p-pref-row is-col">
              <div class="p-pref-row__top">
                <strong>Màu nhấn thương hiệu</strong>
                <span class="p-custom-chip">${ic('palette', 'ic-13')} Tự chọn màu</span>
              </div>
              <div class="p-swatches">
                <i class="sw is-on" style="background:#ff3b7f"></i>
                <i class="sw" style="background:#ff2e6c"></i>
                <i class="sw" style="background:#ff5733"></i>
                <i class="sw" style="background:#ff8c69"></i>
                <i class="sw" style="background:#ffd86b"></i>
                <i class="sw" style="background:#2ed3a7"></i>
                <i class="sw" style="background:#38a3ff"></i>
                <i class="sw" style="background:#a78bfa"></i>
              </div>
            </div>
            <div class="p-pref-row">
              <div><strong>Giảm chuyển động</strong><small>Tắt hiệu ứng bay/rung khi cuộn</small></div>
              ${heartSwitch(false, 'Giảm chuyển động')}
            </div>
          </div>

          <span class="p-sec-label">Hồ sơ &amp; Kỷ niệm</span>
          <div class="c-list-group">
            <div class="c-list-row"><span class="c-list-ic">${ic('edit', 'ic-18')}</span><div class="c-list-row__body"><strong>Chỉnh sửa thông tin</strong><span>Đổi tên và ngày yêu nhau</span></div>${ic('chevron', 'ic-16')}</div>
            <div class="c-list-row"><span class="c-list-ic">${ic('map', 'ic-18')}</span><div class="c-list-row__body"><strong>Bản đồ hẹn hò &amp; Điều ước</strong><span>Nơi đã đi và nơi muốn đi cùng nhau</span></div>${ic('chevron', 'ic-16')}</div>
            <div class="c-list-row"><span class="c-list-ic">${ic('gift', 'ic-18')}</span><div class="c-list-row__body"><strong>Thiệp bí mật</strong><span>Thiệp đã nhận và thiệp tự làm tặng người ấy</span></div>${ic('chevron', 'ic-16')}</div>
          </div>

          <div class="p-card p-card--tight" style="margin-top:10px">
            <div class="p-apk-top">
              <span class="c-list-ic">${ic('download', 'ic-18')}</span>
              <div style="flex:1"><strong>Phiên bản ứng dụng Android</strong><small>Có bản mới v0.0.53 (đang cài v0.0.52)</small></div>
              <button type="button" class="c-btn c-btn--secondary c-btn--xs">Kiểm tra</button>
            </div>
            <div class="p-dl-row" style="margin-top:8px">${downloadPill('Tải APK mới')}</div>
          </div>

          <div class="p-support-row">
            <span>Hỗ trợ kỹ thuật:</span> <a href="#support">support@aiths.cloud</a>
          </div>
          <button type="button" class="c-btn c-btn--danger c-btn--block">Đăng xuất khỏi thiết bị này</button>
        </div>
        ${bottomNav('profile')}
      </div>`,
    },

    /* ── PAGE 9: LOGIN & ONBOARDING (/login + /onboarding) ────────── */
    {
      id: 'auth',
      group: 'extended',
      route: '/login · /onboarding',
      title: '9. Đăng nhập & Onboarding',
      desc: 'Form vi-tương-tác Lucian #062 (Focus halo, Caps Lock, Eye toggle) + Vòng quay Date Wheel 3 cột',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll">
          <header class="p-auth-top">
            <button type="button" class="c-icon-btn c-icon-btn--sm">${ic('back', 'ic-18')}</button>
            <div class="p-auth-prog">
              <div class="p-auth-prog__track"><i style="width:80%"></i></div>
              <span>Đăng nhập / Bước 4</span>
            </div>
            <button type="button" class="c-icon-btn c-icon-btn--sm">${ic('sun', 'ic-18')}</button>
          </header>

          <div class="p-auth-hero">
            <div class="p-auth-emblem">${ic('heart', 'ic-28')}</div>
            <h1>Mừng bạn trở về</h1>
            <p>Đăng nhập để tiếp tục lưu giữ từng khoảnh khắc bên người thương</p>
          </div>

          <div class="c-seg" data-seg-group>
            <button type="button" class="c-seg__btn is-active">${ic('mail', 'ic-14')}<span>Email &amp; OTP</span></button>
            <button type="button" class="c-seg__btn">${ic('google', 'ic-14')}<span>Google</span></button>
          </div>

          <div class="p-card p-auth-card">
            <div class="c-field">
              <label class="c-field__label">Địa chỉ Email</label>
              <div class="p-in-wrap is-focused">
                ${ic('mail', 'ic-17')}
                <input type="email" class="c-input" value="linh.nguyen@gmail.com" readonly/>
              </div>
            </div>

            <div class="c-field" style="margin-top:10px">
              <div class="p-label-row">
                <label class="c-field__label">Mật khẩu</label>
                <span class="p-caps">Caps Lock</span>
                <span class="p-link">Quên mật khẩu?</span>
              </div>
              <div class="p-in-wrap">
                ${ic('lock', 'ic-17')}
                <input type="password" class="c-input" value="••••••••••••" readonly/>
                <span class="p-eye">${ic('eye', 'ic-17')}</span>
              </div>
            </div>

            <button type="button" class="c-btn c-btn--primary c-btn--lg c-btn--block" style="margin-top:14px">
              <span>Gửi mã OTP xác thực</span>${ic('chevron', 'ic-16')}
            </button>
          </div>

          <div class="p-wheel-card">
            <div class="p-wheel-card__head">
              <span class="eyebrow-accent">Onboarding · Vòng quay chọn ngày</span>
              <strong>Ngày hai đứa bắt đầu yêu</strong>
            </div>
            <div class="p-wheel">
              <div class="p-wheel__hl"></div>
              <div class="p-wheel__col">
                <span class="dim">22</span><span class="dim">23</span><span class="sel">24</span><span class="dim">25</span><span class="dim">26</span>
              </div>
              <div class="p-wheel__col">
                <span class="dim">Thg 7</span><span class="dim">Thg 8</span><span class="sel">Thg 9</span><span class="dim">Thg 10</span><span class="dim">Thg 11</span>
              </div>
              <div class="p-wheel__col">
                <span class="dim">2023</span><span class="dim">2024</span><span class="sel">2025</span><span class="dim">2026</span><span class="dim">2027</span>
              </div>
            </div>
            <div class="p-wheel-foot">
              <span>24 tháng 9, 2025</span>
              <span class="c-badge c-badge--gold">428 ngày bên nhau</span>
            </div>
          </div>
        </div>
      </div>`,
    },

    /* ── PAGE 10: REPLIES, SHEETS & COMPONENTS (/app/replies + UI) ── */
    {
      id: 'overlays',
      group: 'extended',
      route: '/app/replies · Overlays',
      title: '10. Phản hồi, Bottom Sheet & UI',
      desc: 'Luồng trả lời Check-in · Trạng thái Buttons/Badges/Toast · Bottom Sheet kính mờ + Reaction bar',
      html: `<div class="phone-shell">
        ${statusBar()}
        <div class="m-scroll p-overlay-bg">
          <header class="p-sec-head">
            <button type="button" class="c-icon-btn c-icon-btn--sm">${ic('back', 'ic-18')}</button>
            <div>
              <span class="eyebrow">Phản hồi khoảnh khắc</span>
              <h1>Trò chuyện (3)</h1>
            </div>
          </header>

          <article class="p-reply-src">
            <img src="${PHOTOS.beachDusk}" alt="Ảnh nguồn"/>
            <div>
              <span class="eyebrow-accent">Minh · 17:52</span>
              <strong>Hoàng hôn màu cam hồng đẹp xỉu luôn</strong>
              <span>Đồng bộ sang Tin nhắn</span>
            </div>
          </article>

          <div class="p-reply-list">
            <div class="p-rbub"><strong>Minh</strong><p>Lần sau quay lại đây chụp thêm cuộn phim nữa nha</p></div>
            <div class="p-rbub is-own"><strong>Linh</strong><p>Chốt đơn liền! Mang theo máy ảnh Polaroid luôn 📸</p></div>
          </div>

          <div class="p-tokens-mini">
            <span class="eyebrow">Trạng thái màu ngữ nghĩa &amp; Toast</span>
            <div class="p-badges-row">
              <span class="c-badge c-badge--ok">Thành công</span>
              <span class="c-badge c-badge--warn">Cảnh báo</span>
              <span class="c-badge c-badge--err">Lỗi mạng</span>
              <span class="c-badge c-badge--info">Thông tin</span>
            </div>
            <div class="p-btns-row">
              <button type="button" class="c-btn c-btn--primary c-btn--sm">Chính</button>
              <button type="button" class="c-btn c-btn--secondary c-btn--sm">Phụ</button>
              <button type="button" class="c-btn c-btn--ghost c-btn--sm">Ghost</button>
              <button type="button" class="c-btn c-btn--primary c-btn--sm" disabled>Khóa</button>
            </div>
            <div class="p-toast-sample">
              <span class="p-toast-dot"></span>
              <span>Đã lưu thay đổi giao diện thành công!</span>
            </div>
          </div>
        </div>

        <div class="p-scrim"></div>
        <div class="p-sheet">
          <i class="p-sheet__grab"></i>
          <div class="p-sheet__reacts">
            <button type="button" class="is-on">❤️</button>
            <button type="button">😂</button>
            <button type="button">🥹</button>
            <button type="button">🔥</button>
            <button type="button">👍</button>
            <button type="button">😮</button>
          </div>
          <div class="p-sheet__row">${ic('reply', 'ic-18')}<span>Trả lời tin nhắn</span></div>
          <div class="p-sheet__row">${ic('gallery', 'ic-18')}<span>Thêm vào Album chung</span></div>
          <div class="p-sheet__row">${ic('download', 'ic-18')}<span>Lưu ảnh chất lượng gốc</span></div>
          <div class="p-sheet__row is-del">${ic('trash', 'ic-18')}<span>Thu hồi tin nhắn</span></div>
        </div>
      </div>`,
    },
  ];
}
