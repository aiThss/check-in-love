import '../styles/20-pages/privacy.css';
import { navigate } from '../router';
import { store } from '../store/index';
import { createThemeToggleButton } from '../components/theme-toggle';
import { iconMarkup } from '../ui/icons/icons';
import { createIconButton } from '../ui/primitives';

export function createPrivacyPolicySections(): HTMLElement {
  const sections = document.createElement('div');
  sections.className = 'p-privacy-sections';
  sections.innerHTML = `
    <article class="p-privacy-card">
      <h2>1. Thông tin tài khoản &amp; Mục đích sử dụng</h2>
      <ul>
        <li><strong>Thông tin bắt buộc để tạo tài khoản:</strong> Tên hiển thị, địa chỉ email, mật khẩu (hoặc xác thực qua Google Sign-In) và mã ghép đôi (Couple Code).</li>
        <li><strong>Thông tin cá nhân hoá (tự nguyện):</strong> Ảnh đại diện, ngày sinh nhật và ngày bắt đầu yêu để hiển thị hồ sơ và nhắc các cột mốc kỷ niệm của hai bạn.</li>
        <li><strong>Dữ liệu thông báo &amp; kết nối:</strong> Mã thiết bị nhận thông báo đẩy (Web Push / Firebase Cloud Messaging) và trạng thái kết nối thời gian thực để báo tin nhắn và hoạt động mới tức thì.</li>
        <li><strong>Ống heo chung &amp; Tự động cộng quỹ (tự nguyện):</strong> Thông tin tài khoản ngân hàng nhận quỹ (nếu hai bạn tự gắn) chỉ dùng để tự sinh mã <strong>VietQR cục bộ ngay trên thiết bị</strong> (không gửi số tài khoản qua dịch vụ ảnh bên thứ ba). Tính năng đọc thông báo ngân hàng trên Android APK mặc định <strong>tắt</strong>; khi bạn chủ động bật, ứng dụng chỉ lọc cục bộ đúng các app ngân hàng bạn chọn cho giao dịch tiền vào có mã quỹ, tuyệt đối không đọc hoặc gửi mã OTP hay tin nhắn cá nhân lên máy chủ.</li>
        <li><strong>Mục đích xử lý:</strong> Chỉ dùng để tạo và duy trì không gian cặp đôi, xác thực đăng nhập/OTP, gửi thông báo và hỗ trợ kỹ thuật khi bạn yêu cầu — <strong>không dùng cho quảng cáo và không bán dữ liệu cho bên thứ ba</strong>.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>2. Bảo mật lưu trữ, thời gian lưu giữ &amp; xử lý sự cố</h2>
      <ul>
        <li>Toàn bộ kết nối giữa thiết bị của bạn và hệ thống <strong>Check IN Love</strong> đều được mã hoá bảo mật trong quá trình truyền tải.</li>
        <li>Ảnh kỷ niệm, hình ảnh trò chuyện và lời nhắn giọng nói (chỉ ghi âm khi bạn chủ động bấm nút Micro) được lưu trong kho lưu trữ riêng tư, <strong>không công khai ra bên ngoài</strong>.</li>
        <li>Chỉ hai thành viên đã đăng nhập trong cùng không gian cặp đôi mới có thể xem và tải ảnh của nhau; dữ liệu giữa các cặp đôi được tách biệt hoàn toàn.</li>
        <li><strong>Thời gian lưu trữ:</strong> Dữ liệu được lưu giữ từ khi bạn đăng ký tài khoản cho đến khi bạn tự xoá nội dung, thu hồi tin nhắn hoặc yêu cầu xoá tài khoản vĩnh viễn.</li>
        <li><strong>Rủi ro &amp; thông báo sự cố:</strong> Dù luôn áp dụng các biện pháp bảo vệ an toàn, môi trường Internet vẫn có thể phát sinh rủi ro bất khả kháng ngoài ý muốn. Nếu phát hiện sự cố ảnh hưởng đến an toàn dữ liệu cá nhân, chúng tôi sẽ kịp thời khắc phục và thông báo chậm nhất trong vòng <strong>72 giờ</strong> theo quy định pháp luật Việt Nam.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>3. Trợ lý AI <code>@boi</code></h2>
      <ul>
        <li>Trợ lý AI <strong>@boi</strong> chỉ kích hoạt khi bạn hoặc người ấy chủ động gắn thẻ <code>@boi</code> trong tin nhắn hoặc trả lời trực tiếp tin nhắn của Boi. Bạn hoàn toàn có quyền không sử dụng tính năng này.</li>
        <li>Khi được gọi, hệ thống chỉ gửi tối đa 10 tin nhắn chữ gần nhất cùng tên hiển thị và số ngày yêu nhau (nếu có) sang <strong>Google Gemini API</strong> (hoặc <strong>Cloudflare Workers AI</strong> dự phòng khi kết nối chính bận hoặc gián đoạn) để tạo câu trả lời — không gửi ảnh riêng tư hay mật khẩu. Check IN Love không tự sử dụng tin nhắn của bạn để huấn luyện AI; việc xử lý câu trả lời tuân theo chính sách của đối tác cung cấp dịch vụ AI tương ứng.</li>
        <li>Cả hai thành viên trong cặp đôi đều có thể thu hồi bất kỳ tin nhắn nào của Boi ngay trong cuộc trò chuyện.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>4. Đối tác hạ tầng &amp; Chuyển dữ liệu ra nước ngoài</h2>
      <p>Để ứng dụng vận hành ổn định, nhanh chóng trên nhiều thiết bị, một phần dữ liệu có thể được lưu trữ và xử lý trên hạ tầng máy chủ toàn cầu đặt ngoài lãnh thổ Việt Nam thông qua các đối tác tin cậy:</p>
      <ul>
        <li><strong>Cloudflare:</strong> Hạ tầng lưu trữ dữ liệu, hình ảnh, vận hành kết nối thời gian thực và xử lý dự phòng cho trợ lý <code>@boi</code>.</li>
        <li><strong>Google Identity &amp; Gemini API:</strong> Đăng nhập một chạm bằng tài khoản Google và xử lý câu trả lời khi bạn gọi <code>@boi</code>.</li>
        <li><strong>Firebase Cloud Messaging (FCM):</strong> Gửi thông báo đẩy tới ứng dụng Android.</li>
        <li><strong>OpenFreeMap:</strong> Hiển thị lớp bản đồ nền trên trang Hành trình yêu (không gửi thông tin cá nhân của bạn).</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>5. Quyền, nghĩa vụ của bạn &amp; Độ tuổi sử dụng</h2>
      <ul>
        <li><strong>Quyền của bạn (theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15):</strong> Bạn có quyền được biết, đồng ý hoặc rút lại sự đồng ý, xem và chỉnh sửa thông tin cá nhân, yêu cầu cung cấp bản sao hoặc xoá vĩnh viễn dữ liệu, yêu cầu hạn chế/phản đối xử lý (gồm quyền không dùng AI <code>@boi</code>) và quyền khiếu nại theo pháp luật Việt Nam.</li>
        <li><strong>Thời hạn giải quyết yêu cầu:</strong> Chúng tôi xác nhận tiếp nhận trong <strong>02 ngày làm việc</strong>; hoàn tất yêu cầu xem, chỉnh sửa hoặc cung cấp dữ liệu trong <strong>10–15 ngày</strong>; thực hiện rút lại sự đồng ý hoặc hạn chế xử lý trong <strong>15 ngày</strong>; và xoá vĩnh viễn dữ liệu trong <strong>20–30 ngày</strong> kể từ khi nhận yêu cầu hợp lệ.</li>
        <li><strong>Nghĩa vụ của bạn:</strong> Tự bảo mật thông tin đăng nhập, mã ghép đôi và tôn trọng quyền riêng tư của người còn lại khi sử dụng ứng dụng.</li>
        <li><strong>Độ tuổi sử dụng:</strong> Ứng dụng dành cho người từ đủ <strong>16 tuổi trở lên</strong>. Chúng tôi không cố ý thu thập dữ liệu của trẻ em dưới 16 tuổi khi chưa có sự đồng ý của cha, mẹ hoặc người đại diện theo pháp luật; nếu phát hiện trường hợp chưa đủ điều kiện, vui lòng liên hệ để chúng tôi xoá dữ liệu kịp thời.</li>
      </ul>
    </article>

    <article class="p-privacy-card">
      <h2>6. Bản quyền tài nguyên &amp; Liên hệ</h2>
      <ul>
        <li><strong>Tài nguyên mã nguồn mở (MIT):</strong> Hình món ăn và biểu tượng địa danh sử dụng từ <strong>vnlogos</strong> (giấy phép MIT, Copyright © 2026 Nguyễn Văn Rin).</li>
        <li><strong>Nhãn hiệu bên thứ ba:</strong> Logo quán ăn, cà phê và địa điểm là nhãn hiệu thuộc quyền sở hữu của các thương hiệu tương ứng, chỉ dùng ở kích thước nhỏ để nhận diện địa điểm check-in và không mang ý nghĩa liên kết hay tài trợ.</li>
      </ul>
      <p><strong>Đơn vị vận hành &amp; tiếp nhận yêu cầu:</strong> Đội ngũ phát triển Check IN Love (<code>couple.io.vn</code>). Mọi yêu cầu xuất/xoá dữ liệu, rút lại sự đồng ý hoặc báo cáo sự cố bảo mật, vui lòng gửi email tới:</p>
      <a class="p-privacy-mail" href="mailto:support@aiths.cloud">
        ${iconMarkup('mail', { size: 20 })}
        <span>support@aiths.cloud</span>
      </a>
    </article>
  `;
  return sections;
}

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
        if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) {
          window.history.back();
          return;
        }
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
    <p class="p-privacy-hero__sub">Không gian riêng tư của hai đứa được bảo vệ từ lúc đăng ký đến khi lưu trữ.</p>
    <span class="p-privacy-updated">Cập nhật lần cuối: 05/12/2026</span>
  `;
  root.appendChild(hero);
  root.appendChild(createPrivacyPolicySections());

  return root;
}
