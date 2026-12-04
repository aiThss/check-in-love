import '../styles/20-pages/privacy.css';
import { navigate } from '../router';
import { store } from '../store/index';
import { createThemeToggleButton } from '../components/theme-toggle';
import { iconMarkup } from '../ui/icons/icons';
import { createIconButton } from '../ui/primitives';

export function renderPrivacyPage(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'page-no-nav p-privacy animate-fade-in';

  const topBar = document.createElement('header');
  topBar.className = 'p-privacy-topbar';
  topBar.appendChild(
    createIconButton({
      icon: 'back',
      ariaLabel: 'Quay lại',
      onClick: () => {
        if (store.isAuthenticated()) navigate('/app/profile');
        else navigate('/login');
      },
    }),
  );

  const topTitle = document.createElement('span');
  topTitle.className = 'p-privacy-topbar__label';
  topTitle.textContent = 'Check IN Love · Quyền riêng tư';

  const themeWrap = document.createElement('div');
  themeWrap.appendChild(createThemeToggleButton());

  topBar.append(topTitle, themeWrap);
  root.appendChild(topBar);

  const hero = document.createElement('section');
  hero.className = 'p-privacy-hero';
  hero.innerHTML = `
    <div class="p-privacy-hero__badge" aria-hidden="true">${iconMarkup('shield', { size: 28, variant: 'filled' })}</div>
    <h1>Chính sách bảo mật</h1>
    <p class="p-privacy-hero__sub">Không gian riêng tư của hai đứa được bảo vệ từ lúc gửi ảnh đến khi lưu trữ.</p>
    <span class="p-privacy-updated">Cập nhật lần cuối: 05/12/2026</span>
  `;
  root.appendChild(hero);

  const sections = document.createElement('div');
  sections.className = 'p-privacy-sections';
  sections.innerHTML = `
    <article class="p-privacy-card">
      <h2>1. Dữ liệu chúng tôi thu thập</h2>
      <ul>
        <li><strong>Thông tin tài khoản:</strong> Tên hiển thị, địa chỉ email, ảnh đại diện (tự tải lên hoặc từ Google Sign-In) và mã ghép đôi (Couple Code).</li>
        <li><strong>Nội dung cặp đôi:</strong> Ảnh check-in, lời nhắn, cảm xúc, tin nhắn trò chuyện, album ảnh chung, điểm đến trên bản đồ hành trình yêu, ngày kỷ niệm và thiệp bí mật.</li>
        <li><strong>Dữ liệu kỹ thuật phục vụ thông báo:</strong> Token thông báo đẩy (Web Push / Firebase Cloud Messaging) và trạng thái kết nối thời gian thực để báo tin nhắn và check-in tức thì.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>2. Bảo mật lưu trữ &amp; Quyền truy cập ảnh riêng tư</h2>
      <ul>
        <li>Toàn bộ kết nối giữa thiết bị của bạn và máy chủ <strong>couple.io.vn / api.couple.io.vn</strong> đều được mã hoá bằng <strong>HTTPS/TLS</strong> với chính sách bảo mật trình duyệt (CSP, HSTS, chống nhúng iframe).</li>
        <li>Mọi ảnh check-in, ảnh tin nhắn, ảnh nền chat và thiệp kỷ niệm đều được lưu trong kho lưu trữ riêng tư (Cloudflare R2) và <strong>không công khai cho bên ngoài</strong>.</li>
        <li>Ảnh chỉ được cấp phát qua <strong>liên kết ký xác thực HMAC có thời hạn ngắn</strong> gắn với đúng nhóm cặp đôi, và khi tải ảnh về máy luôn yêu cầu xác thực phiên đăng nhập (JWT) kèm kiểm tra quyền sở hữu trong cơ sở dữ liệu.</li>
        <li>Dữ liệu giữa các cặp đôi được cô lập hoàn toàn theo <code>couple_id</code> — cặp đôi khác tuyệt đối không thể xem, tìm kiếm hay tải ảnh của bạn.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>3. Xử lý trợ lý AI <code>@boi</code></h2>
      <ul>
        <li>Trợ lý AI <strong>@boi</strong> chỉ được kích hoạt khi bạn hoặc người ấy chủ động gắn thẻ <code>@boi</code> trong tin nhắn hoặc trả lời trực tiếp tin nhắn của Boi.</li>
        <li>Khi được gọi, hệ thống chỉ gửi tối đa 10 tin nhắn chữ gần nhất cùng tên hiển thị sang <strong>Google Gemini API</strong> để tạo câu trả lời — không gửi ảnh riêng tư, không gửi mật khẩu hay thông tin nhạy cảm, và không sử dụng dữ liệu tin nhắn để huấn luyện mô hình công khai.</li>
        <li>Cả hai thành viên trong cặp đôi đều có thể thu hồi bất kỳ tin nhắn nào của Boi ngay trong cuộc trò chuyện.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>4. Dịch vụ bên thứ ba tin cậy</h2>
      <ul>
        <li><strong>Cloudflare (Pages, Workers, D1, R2, Durable Objects):</strong> Hạ tầng lưu trữ dữ liệu, ảnh và truyền tin thời gian thực.</li>
        <li><strong>Google Identity &amp; Gemini API:</strong> Đăng nhập một chạm bằng tài khoản Google và xử lý câu trả lời khi gọi <code>@boi</code>.</li>
        <li><strong>Firebase Cloud Messaging (FCM):</strong> Gửi thông báo đẩy tới ứng dụng Android.</li>
        <li><strong>OpenFreeMap:</strong> Hiển thị lớp bản đồ nền trên trang Hành trình yêu (không gửi thông tin cá nhân của bạn).</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>5. Quyền kiểm soát dữ liệu &amp; Liên hệ</h2>
      <p>Bạn luôn toàn quyền chỉnh sửa thông tin cá nhân, thu hồi tin nhắn, xoá album, thay đổi ảnh đại diện hoặc đăng xuất khỏi thiết bị bất kỳ lúc nào.</p>
      <p>Nếu bạn muốn yêu cầu xuất hoặc xoá vĩnh viễn toàn bộ tài khoản và dữ liệu cặp đôi, hoặc phát hiện vấn đề bảo mật, vui lòng gửi email trực tiếp tới:</p>
      <a class="p-privacy-mail" href="mailto:support@aiths.cloud">
        ${iconMarkup('mail', { size: 20 })}
        <span>support@aiths.cloud</span>
      </a>
    </article>
  `;
  root.appendChild(sections);

  return root;
}
