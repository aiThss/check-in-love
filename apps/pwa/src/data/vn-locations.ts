/**
 * Full Vietnam administrative directory: 63 provinces/municipalities & all 696 districts/towns.
 * Used by Profile location combobox (for @boi AI weather & dining).
 */

export interface VnProvinceEntry {
  readonly code: number;
  readonly name: string;
  readonly fullName: string;
  readonly lat: number;
  readonly lon: number;
  readonly featured: boolean;
  readonly aliases: string;
  readonly districts: readonly string[];
}

export interface VnLocationMatch {
  readonly label: string;
  readonly subtitle: string;
  readonly provinceName: string;
  readonly districtName?: string;
  readonly lat: number;
  readonly lon: number;
  readonly isProvince: boolean;
}

type RawProvinceTuple = readonly [
  code: number,
  name: string,
  fullName: string,
  lat: number,
  lon: number,
  featured: 0 | 1,
  aliases: string,
  districts: readonly string[],
];

const RAW_VN_PROVINCES: readonly RawProvinceTuple[] = [[1,"Hà Nội","Thành phố Hà Nội",21.0285,105.8542,1,"hn ha noi",["Quận Ba Đình","Quận Hoàn Kiếm","Quận Tây Hồ","Quận Long Biên","Quận Cầu Giấy","Quận Đống Đa","Quận Hai Bà Trưng","Quận Hoàng Mai","Quận Thanh Xuân","Huyện Sóc Sơn","Huyện Đông Anh","Huyện Gia Lâm","Quận Nam Từ Liêm","Huyện Thanh Trì","Quận Bắc Từ Liêm","Huyện Mê Linh","Quận Hà Đông","Thị xã Sơn Tây","Huyện Ba Vì","Huyện Phúc Thọ","Huyện Đan Phượng","Huyện Hoài Đức","Huyện Quốc Oai","Huyện Thạch Thất","Huyện Chương Mỹ","Huyện Thanh Oai","Huyện Thường Tín","Huyện Phú Xuyên","Huyện Ứng Hòa","Huyện Mỹ Đức"]],[79,"TP. Hồ Chí Minh","Thành phố Hồ Chí Minh",10.8231,106.6297,1,"hcm tphcm sg sai gon ho chi minh",["Quận 1","Quận 12","Quận Gò Vấp","Quận Bình Thạnh","Quận Tân Bình","Quận Tân Phú","Quận Phú Nhuận","Thành phố Thủ Đức","Quận 3","Quận 10","Quận 11","Quận 4","Quận 5","Quận 6","Quận 8","Quận Bình Tân","Quận 7","Huyện Củ Chi","Huyện Hóc Môn","Huyện Bình Chánh","Huyện Nhà Bè","Huyện Cần Giờ"]],[48,"Đà Nẵng","Thành phố Đà Nẵng",16.0544,108.2022,1,"dn da nang",["Quận Liên Chiểu","Quận Thanh Khê","Quận Hải Châu","Quận Sơn Trà","Quận Ngũ Hành Sơn","Quận Cẩm Lệ","Huyện Hòa Vang","Huyện Hoàng Sa"]],[31,"Hải Phòng","Thành phố Hải Phòng",20.8449,106.6881,1,"hp hai phong",["Quận Hồng Bàng","Quận Ngô Quyền","Quận Lê Chân","Quận Hải An","Quận Kiến An","Quận Đồ Sơn","Quận Dương Kinh","Thành phố Thuỷ Nguyên","Quận An Dương","Huyện An Lão","Huyện Kiến Thuỵ","Huyện Tiên Lãng","Huyện Vĩnh Bảo","Huyện Cát Hải","Huyện Bạch Long Vĩ"]],[92,"Cần Thơ","Thành phố Cần Thơ",10.0452,105.7469,1,"ct can tho",["Quận Ninh Kiều","Quận Ô Môn","Quận Bình Thuỷ","Quận Cái Răng","Quận Thốt Nốt","Huyện Vĩnh Thạnh","Huyện Cờ Đỏ","Huyện Phong Điền","Huyện Thới Lai"]],[46,"Huế","Thành phố Huế",16.4637,107.5909,1,"hue thua thien hue",["Quận Thuận Hóa","Quận Phú Xuân","Thị xã Phong Điền","Huyện Quảng Điền","Huyện Phú Vang","Thị xã Hương Thủy","Thị xã Hương Trà","Huyện A Lưới","Huyện Phú Lộc"]],[89,"An Giang","Tỉnh An Giang",10.3864,105.4352,0,"",["Thành phố Long Xuyên","Thành phố Châu Đốc","Huyện An Phú","Thị xã Tân Châu","Huyện Phú Tân","Huyện Châu Phú","Thị xã Tịnh Biên","Huyện Tri Tôn","Huyện Châu Thành","Huyện Chợ Mới","Huyện Thoại Sơn"]],[77,"Bà Rịa - Vũng Tàu","Tỉnh Bà Rịa - Vũng Tàu",10.346,107.0843,0,"vung tau brvt ba ria",["Thành phố Vũng Tàu","Thành phố Bà Rịa","Huyện Châu Đức","Huyện Xuyên Mộc","Huyện Long Đất","Thị xã Phú Mỹ","Huyện Côn Đảo"]],[95,"Bạc Liêu","Tỉnh Bạc Liêu",9.2941,105.7278,0,"",["Thành phố Bạc Liêu","Huyện Hồng Dân","Huyện Phước Long","Huyện Vĩnh Lợi","Thị xã Giá Rai","Huyện Đông Hải","Huyện Hoà Bình"]],[24,"Bắc Giang","Tỉnh Bắc Giang",21.2731,106.1946,0,"",["Thành phố Bắc Giang","Huyện Yên Thế","Huyện Tân Yên","Huyện Lạng Giang","Huyện Lục Nam","Huyện Lục Ngạn","Huyện Sơn Động","Thị xã Việt Yên","Huyện Hiệp Hòa","Thị xã Chũ"]],[6,"Bắc Kạn","Tỉnh Bắc Kạn",22.147,105.8348,0,"",["Thành Phố Bắc Kạn","Huyện Pác Nặm","Huyện Ba Bể","Huyện Ngân Sơn","Huyện Bạch Thông","Huyện Chợ Đồn","Huyện Chợ Mới","Huyện Na Rì"]],[27,"Bắc Ninh","Tỉnh Bắc Ninh",21.1861,106.0763,0,"",["Thành phố Bắc Ninh","Huyện Yên Phong","Thị xã Quế Võ","Huyện Tiên Du","Thành phố Từ Sơn","Thị xã Thuận Thành","Huyện Gia Bình","Huyện Lương Tài"]],[83,"Bến Tre","Tỉnh Bến Tre",10.2434,106.3756,0,"",["Thành phố Bến Tre","Huyện Châu Thành","Huyện Chợ Lách","Huyện Mỏ Cày Nam","Huyện Giồng Trôm","Huyện Bình Đại","Huyện Ba Tri","Huyện Thạnh Phú","Huyện Mỏ Cày Bắc"]],[74,"Bình Dương","Tỉnh Bình Dương",10.9804,106.6519,0,"thu dau mot binh duong",["Thành phố Thủ Dầu Một","Huyện Bàu Bàng","Huyện Dầu Tiếng","Thành phố Bến Cát","Huyện Phú Giáo","Thành phố Tân Uyên","Thành phố Dĩ An","Thành phố Thuận An","Huyện Bắc Tân Uyên"]],[52,"Bình Định","Tỉnh Bình Định",13.782,109.2197,0,"quy nhon binh dinh",["Thành phố Quy Nhơn","Huyện An Lão","Thị xã Hoài Nhơn","Huyện Hoài Ân","Huyện Phù Mỹ","Huyện Vĩnh Thạnh","Huyện Tây Sơn","Huyện Phù Cát","Thị xã An Nhơn","Huyện Tuy Phước","Huyện Vân Canh"]],[70,"Bình Phước","Tỉnh Bình Phước",11.535,106.8827,0,"",["Thị xã Phước Long","Thành phố Đồng Xoài","Thị xã Bình Long","Huyện Bù Gia Mập","Huyện Lộc Ninh","Huyện Bù Đốp","Huyện Hớn Quản","Huyện Đồng Phú","Huyện Bù Đăng","Thị xã Chơn Thành","Huyện Phú Riềng"]],[60,"Bình Thuận","Tỉnh Bình Thuận",10.9289,108.1021,0,"",["Thành phố Phan Thiết","Thị xã La Gi","Huyện Tuy Phong","Huyện Bắc Bình","Huyện Hàm Thuận Bắc","Huyện Hàm Thuận Nam","Huyện Tánh Linh","Huyện Đức Linh","Huyện Hàm Tân","Huyện Phú Quí"]],[96,"Cà Mau","Tỉnh Cà Mau",9.1768,105.1524,0,"",["Thành phố Cà Mau","Huyện U Minh","Huyện Thới Bình","Huyện Trần Văn Thời","Huyện Cái Nước","Huyện Đầm Dơi","Huyện Năm Căn","Huyện Phú Tân","Huyện Ngọc Hiển"]],[4,"Cao Bằng","Tỉnh Cao Bằng",22.6657,106.2579,0,"",["Thành phố Cao Bằng","Huyện Bảo Lâm","Huyện Bảo Lạc","Huyện Hà Quảng","Huyện Trùng Khánh","Huyện Hạ Lang","Huyện Quảng Hòa","Huyện Hoà An","Huyện Nguyên Bình","Huyện Thạch An"]],[66,"Đắk Lắk","Tỉnh Đắk Lắk",12.6667,108.05,0,"bmt buon ma thuot dak lak",["Thành phố Buôn Ma Thuột","Thị xã Buôn Hồ","Huyện Ea H'leo","Huyện Ea Súp","Huyện Buôn Đôn","Huyện Cư M'gar","Huyện Krông Búk","Huyện Krông Năng","Huyện Ea Kar","Huyện M'Đrắk","Huyện Krông Bông","Huyện Krông Pắc","Huyện Krông A Na","Huyện Lắk","Huyện Cư Kuin"]],[67,"Đắk Nông","Tỉnh Đắk Nông",12.0042,107.6907,0,"",["Thành phố Gia Nghĩa","Huyện Đăk Glong","Huyện Cư Jút","Huyện Đắk Mil","Huyện Krông Nô","Huyện Đắk Song","Huyện Đắk R'Lấp","Huyện Tuy Đức"]],[11,"Điện Biên","Tỉnh Điện Biên",21.386,103.023,0,"",["Thành phố Điện Biên Phủ","Thị xã Mường Lay","Huyện Mường Nhé","Huyện Mường Chà","Huyện Tủa Chùa","Huyện Tuần Giáo","Huyện Điện Biên","Huyện Điện Biên Đông","Huyện Mường Ảng","Huyện Nậm Pồ"]],[75,"Đồng Nai","Tỉnh Đồng Nai",10.9465,106.8427,0,"bien hoa dong nai",["Thành phố Biên Hòa","Thành phố Long Khánh","Huyện Tân Phú","Huyện Vĩnh Cửu","Huyện Định Quán","Huyện Trảng Bom","Huyện Thống Nhất","Huyện Cẩm Mỹ","Huyện Long Thành","Huyện Xuân Lộc","Huyện Nhơn Trạch"]],[87,"Đồng Tháp","Tỉnh Đồng Tháp",10.4592,105.6325,0,"",["Thành phố Cao Lãnh","Thành phố Sa Đéc","Thành phố Hồng Ngự","Huyện Tân Hồng","Huyện Hồng Ngự","Huyện Tam Nông","Huyện Tháp Mười","Huyện Cao Lãnh","Huyện Thanh Bình","Huyện Lấp Vò","Huyện Lai Vung","Huyện Châu Thành"]],[64,"Gia Lai","Tỉnh Gia Lai",13.9833,108,0,"",["Thành phố Pleiku","Thị xã An Khê","Thị xã Ayun Pa","Huyện KBang","Huyện Đăk Đoa","Huyện Chư Păh","Huyện Ia Grai","Huyện Mang Yang","Huyện Kông Chro","Huyện Đức Cơ","Huyện Chư Prông","Huyện Chư Sê","Huyện Đăk Pơ","Huyện Ia Pa","Huyện Krông Pa","Huyện Phú Thiện","Huyện Chư Pưh"]],[2,"Hà Giang","Tỉnh Hà Giang",22.8233,104.9836,0,"",["Thành phố Hà Giang","Huyện Đồng Văn","Huyện Mèo Vạc","Huyện Yên Minh","Huyện Quản Bạ","Huyện Vị Xuyên","Huyện Bắc Mê","Huyện Hoàng Su Phì","Huyện Xín Mần","Huyện Bắc Quang","Huyện Quang Bình"]],[35,"Hà Nam","Tỉnh Hà Nam",20.5411,105.9229,0,"",["Thành phố Phủ Lý","Thị xã Duy Tiên","Thị xã Kim Bảng","Huyện Thanh Liêm","Huyện Bình Lục","Huyện Lý Nhân"]],[42,"Hà Tĩnh","Tỉnh Hà Tĩnh",18.3428,105.9057,0,"",["Thành phố Hà Tĩnh","Thị xã Hồng Lĩnh","Huyện Hương Sơn","Huyện Đức Thọ","Huyện Vũ Quang","Huyện Nghi Xuân","Huyện Can Lộc","Huyện Hương Khê","Huyện Thạch Hà","Huyện Cẩm Xuyên","Huyện Kỳ Anh","Thị xã Kỳ Anh"]],[30,"Hải Dương","Tỉnh Hải Dương",20.9373,106.3146,0,"",["Thành phố Hải Dương","Thành phố Chí Linh","Huyện Nam Sách","Thị xã Kinh Môn","Huyện Kim Thành","Huyện Thanh Hà","Huyện Cẩm Giàng","Huyện Bình Giang","Huyện Gia Lộc","Huyện Tứ Kỳ","Huyện Ninh Giang","Huyện Thanh Miện"]],[93,"Hậu Giang","Tỉnh Hậu Giang",9.7845,105.4701,0,"",["Thành phố Vị Thanh","Thành phố Ngã Bảy","Huyện Châu Thành A","Huyện Châu Thành","Huyện Phụng Hiệp","Huyện Vị Thuỷ","Huyện Long Mỹ","Thị xã Long Mỹ"]],[17,"Hoà Bình","Tỉnh Hoà Bình",20.8172,105.3376,0,"",["Thành phố Hòa Bình","Huyện Đà Bắc","Huyện Lương Sơn","Huyện Kim Bôi","Huyện Cao Phong","Huyện Tân Lạc","Huyện Mai Châu","Huyện Lạc Sơn","Huyện Yên Thủy","Huyện Lạc Thủy"]],[33,"Hưng Yên","Tỉnh Hưng Yên",20.6464,106.0511,0,"",["Thành phố Hưng Yên","Huyện Văn Lâm","Huyện Văn Giang","Huyện Yên Mỹ","Thị xã Mỹ Hào","Huyện Ân Thi","Huyện Khoái Châu","Huyện Kim Động","Huyện Tiên Lữ","Huyện Phù Cừ"]],[56,"Khánh Hòa","Tỉnh Khánh Hòa",12.2388,109.1967,0,"nha trang khanh hoa",["Thành phố Nha Trang","Thành phố Cam Ranh","Huyện Cam Lâm","Huyện Vạn Ninh","Thị xã Ninh Hòa","Huyện Khánh Vĩnh","Huyện Diên Khánh","Huyện Khánh Sơn","Huyện Trường Sa"]],[91,"Kiên Giang","Tỉnh Kiên Giang",10.0125,105.0809,0,"phu quoc kien giang",["Thành phố Rạch Giá","Thành phố Hà Tiên","Huyện Kiên Lương","Huyện Hòn Đất","Huyện Tân Hiệp","Huyện Châu Thành","Huyện Giồng Riềng","Huyện Gò Quao","Huyện An Biên","Huyện An Minh","Huyện Vĩnh Thuận","Thành phố Phú Quốc","Huyện Kiên Hải","Huyện U Minh Thượng","Huyện Giang Thành"]],[62,"Kon Tum","Tỉnh Kon Tum",14.3497,108.0005,0,"",["Thành phố Kon Tum","Huyện Đắk Glei","Huyện Ngọc Hồi","Huyện Đắk Tô","Huyện Kon Plông","Huyện Kon Rẫy","Huyện Đắk Hà","Huyện Sa Thầy","Huyện Tu Mơ Rông","Huyện Ia H' Drai"]],[12,"Lai Châu","Tỉnh Lai Châu",22.3964,103.4582,0,"",["Thành phố Lai Châu","Huyện Tam Đường","Huyện Mường Tè","Huyện Sìn Hồ","Huyện Phong Thổ","Huyện Than Uyên","Huyện Tân Uyên","Huyện Nậm Nhùn"]],[20,"Lạng Sơn","Tỉnh Lạng Sơn",21.8537,106.7615,0,"",["Thành phố Lạng Sơn","Huyện Tràng Định","Huyện Bình Gia","Huyện Văn Lãng","Huyện Cao Lộc","Huyện Văn Quan","Huyện Bắc Sơn","Huyện Hữu Lũng","Huyện Chi Lăng","Huyện Lộc Bình","Huyện Đình Lập"]],[10,"Lào Cai","Tỉnh Lào Cai",22.4856,103.9707,0,"sapa sa pa lao cai",["Thành phố Lào Cai","Huyện Bát Xát","Huyện Mường Khương","Huyện Si Ma Cai","Huyện Bắc Hà","Huyện Bảo Thắng","Huyện Bảo Yên","Thị xã Sa Pa","Huyện Văn Bàn"]],[68,"Lâm Đồng","Tỉnh Lâm Đồng",11.9404,108.4583,0,"da lat lam dong",["Thành phố Đà Lạt","Thành phố Bảo Lộc","Huyện Đam Rông","Huyện Lạc Dương","Huyện Lâm Hà","Huyện Đơn Dương","Huyện Đức Trọng","Huyện Di Linh","Huyện Bảo Lâm","Huyện Đạ Huoai"]],[80,"Long An","Tỉnh Long An",10.5359,106.4137,0,"",["Thành phố Tân An","Thị xã Kiến Tường","Huyện Tân Hưng","Huyện Vĩnh Hưng","Huyện Mộc Hóa","Huyện Tân Thạnh","Huyện Thạnh Hóa","Huyện Đức Huệ","Huyện Đức Hòa","Huyện Bến Lức","Huyện Thủ Thừa","Huyện Tân Trụ","Huyện Cần Đước","Huyện Cần Giuộc","Huyện Châu Thành"]],[36,"Nam Định","Tỉnh Nam Định",20.4388,106.1621,0,"",["Thành phố Nam Định","Huyện Vụ Bản","Huyện Ý Yên","Huyện Nghĩa Hưng","Huyện Nam Trực","Huyện Trực Ninh","Huyện Xuân Trường","Huyện Giao Thủy","Huyện Hải Hậu"]],[40,"Nghệ An","Tỉnh Nghệ An",18.6796,105.6813,0,"vinh nghe an",["Thành phố Vinh","Thị xã Thái Hoà","Huyện Quế Phong","Huyện Quỳ Châu","Huyện Kỳ Sơn","Huyện Tương Dương","Huyện Nghĩa Đàn","Huyện Quỳ Hợp","Huyện Quỳnh Lưu","Huyện Con Cuông","Huyện Tân Kỳ","Huyện Anh Sơn","Huyện Diễn Châu","Huyện Yên Thành","Huyện Đô Lương","Huyện Thanh Chương","Huyện Nghi Lộc","Huyện Nam Đàn","Huyện Hưng Nguyên","Thị xã Hoàng Mai"]],[37,"Ninh Bình","Tỉnh Ninh Bình",20.2506,105.9745,0,"",["Thành phố Tam Điệp","Huyện Nho Quan","Huyện Gia Viễn","Thành phố Hoa Lư","Huyện Yên Khánh","Huyện Kim Sơn","Huyện Yên Mô"]],[58,"Ninh Thuận","Tỉnh Ninh Thuận",11.5643,108.9886,0,"",["Thành phố Phan Rang - Tháp Chàm","Huyện Bác Ái","Huyện Ninh Sơn","Huyện Ninh Hải","Huyện Ninh Phước","Huyện Thuận Bắc","Huyện Thuận Nam"]],[25,"Phú Thọ","Tỉnh Phú Thọ",21.3227,105.4019,0,"",["Thành phố Việt Trì","Thị xã Phú Thọ","Huyện Đoan Hùng","Huyện Hạ Hoà","Huyện Thanh Ba","Huyện Phù Ninh","Huyện Yên Lập","Huyện Cẩm Khê","Huyện Tam Nông","Huyện Lâm Thao","Huyện Thanh Sơn","Huyện Thanh Thuỷ","Huyện Tân Sơn"]],[54,"Phú Yên","Tỉnh Phú Yên",13.0955,109.3209,0,"",["Thành phố Tuy Hoà","Thị xã Sông Cầu","Huyện Đồng Xuân","Huyện Tuy An","Huyện Sơn Hòa","Huyện Sông Hinh","Huyện Tây Hoà","Huyện Phú Hoà","Thị xã Đông Hòa"]],[44,"Quảng Bình","Tỉnh Quảng Bình",17.4689,106.6223,0,"",["Thành Phố Đồng Hới","Huyện Minh Hóa","Huyện Tuyên Hóa","Huyện Quảng Trạch","Huyện Bố Trạch","Huyện Quảng Ninh","Huyện Lệ Thủy","Thị xã Ba Đồn"]],[49,"Quảng Nam","Tỉnh Quảng Nam",15.5736,108.474,0,"",["Thành phố Tam Kỳ","Thành phố Hội An","Huyện Tây Giang","Huyện Đông Giang","Huyện Đại Lộc","Thị xã Điện Bàn","Huyện Duy Xuyên","Huyện Quế Sơn","Huyện Nam Giang","Huyện Phước Sơn","Huyện Hiệp Đức","Huyện Thăng Bình","Huyện Tiên Phước","Huyện Bắc Trà My","Huyện Nam Trà My","Huyện Núi Thành","Huyện Phú Ninh"]],[51,"Quảng Ngãi","Tỉnh Quảng Ngãi",15.1214,108.8044,0,"",["Thành phố Quảng Ngãi","Huyện Bình Sơn","Huyện Trà Bồng","Huyện Sơn Tịnh","Huyện Tư Nghĩa","Huyện Sơn Hà","Huyện Sơn Tây","Huyện Minh Long","Huyện Nghĩa Hành","Huyện Mộ Đức","Thị xã Đức Phổ","Huyện Ba Tơ","Huyện Lý Sơn"]],[22,"Quảng Ninh","Tỉnh Quảng Ninh",20.9599,107.0425,0,"ha long quang ninh",["Thành phố Hạ Long","Thành phố Móng Cái","Thành phố Cẩm Phả","Thành phố Uông Bí","Huyện Bình Liêu","Huyện Tiên Yên","Huyện Đầm Hà","Huyện Hải Hà","Huyện Ba Chẽ","Huyện Vân Đồn","Thành phố Đông Triều","Thị xã Quảng Yên","Huyện Cô Tô"]],[45,"Quảng Trị","Tỉnh Quảng Trị",16.8163,107.1003,0,"",["Thành phố Đông Hà","Thị xã Quảng Trị","Huyện Vĩnh Linh","Huyện Hướng Hóa","Huyện Gio Linh","Huyện Đa Krông","Huyện Cam Lộ","Huyện Triệu Phong","Huyện Hải Lăng","Huyện Cồn Cỏ"]],[94,"Sóc Trăng","Tỉnh Sóc Trăng",9.6037,105.98,0,"",["Thành phố Sóc Trăng","Huyện Châu Thành","Huyện Kế Sách","Huyện Mỹ Tú","Huyện Cù Lao Dung","Huyện Long Phú","Huyện Mỹ Xuyên","Thị xã Ngã Năm","Huyện Thạnh Trị","Thị xã Vĩnh Châu","Huyện Trần Đề"]],[14,"Sơn La","Tỉnh Sơn La",21.3256,103.9188,0,"",["Thành phố Sơn La","Huyện Quỳnh Nhai","Huyện Thuận Châu","Huyện Mường La","Huyện Bắc Yên","Huyện Phù Yên","Huyện Mộc Châu","Huyện Yên Châu","Huyện Mai Sơn","Huyện Sông Mã","Huyện Sốp Cộp","Huyện Vân Hồ"]],[72,"Tây Ninh","Tỉnh Tây Ninh",11.31,106.0983,0,"",["Thành phố Tây Ninh","Huyện Tân Biên","Huyện Tân Châu","Huyện Dương Minh Châu","Huyện Châu Thành","Thị xã Hòa Thành","Huyện Gò Dầu","Huyện Bến Cầu","Thị xã Trảng Bàng"]],[34,"Thái Bình","Tỉnh Thái Bình",20.4463,106.3366,0,"",["Thành phố Thái Bình","Huyện Quỳnh Phụ","Huyện Hưng Hà","Huyện Đông Hưng","Huyện Thái Thụy","Huyện Tiền Hải","Huyện Kiến Xương","Huyện Vũ Thư"]],[19,"Thái Nguyên","Tỉnh Thái Nguyên",21.5942,105.8482,0,"",["Thành phố Thái Nguyên","Thành phố Sông Công","Huyện Định Hóa","Huyện Phú Lương","Huyện Đồng Hỷ","Huyện Võ Nhai","Huyện Đại Từ","Thành phố Phổ Yên","Huyện Phú Bình"]],[38,"Thanh Hóa","Tỉnh Thanh Hóa",19.8067,105.7852,0,"",["Thành phố Thanh Hóa","Thị xã Bỉm Sơn","Thành phố Sầm Sơn","Huyện Mường Lát","Huyện Quan Hóa","Huyện Bá Thước","Huyện Quan Sơn","Huyện Lang Chánh","Huyện Ngọc Lặc","Huyện Cẩm Thủy","Huyện Thạch Thành","Huyện Hà Trung","Huyện Vĩnh Lộc","Huyện Yên Định","Huyện Thọ Xuân","Huyện Thường Xuân","Huyện Triệu Sơn","Huyện Thiệu Hóa","Huyện Hoằng Hóa","Huyện Hậu Lộc","Huyện Nga Sơn","Huyện Như Xuân","Huyện Như Thanh","Huyện Nông Cống","Huyện Quảng Xương","Thị xã Nghi Sơn"]],[82,"Tiền Giang","Tỉnh Tiền Giang",10.36,106.36,0,"",["Thành phố Mỹ Tho","Thành phố Gò Công","Thị xã Cai Lậy","Huyện Tân Phước","Huyện Cái Bè","Huyện Cai Lậy","Huyện Châu Thành","Huyện Chợ Gạo","Huyện Gò Công Tây","Huyện Gò Công Đông","Huyện Tân Phú Đông"]],[84,"Trà Vinh","Tỉnh Trà Vinh",9.9347,106.3453,0,"",["Thành phố Trà Vinh","Huyện Càng Long","Huyện Cầu Kè","Huyện Tiểu Cần","Huyện Châu Thành","Huyện Cầu Ngang","Huyện Trà Cú","Huyện Duyên Hải","Thị xã Duyên Hải"]],[8,"Tuyên Quang","Tỉnh Tuyên Quang",21.8236,105.2142,0,"",["Thành phố Tuyên Quang","Huyện Lâm Bình","Huyện Na Hang","Huyện Chiêm Hóa","Huyện Hàm Yên","Huyện Yên Sơn","Huyện Sơn Dương"]],[86,"Vĩnh Long","Tỉnh Vĩnh Long",10.2537,105.9722,0,"",["Thành phố Vĩnh Long","Huyện Long Hồ","Huyện Mang Thít","Huyện Vũng Liêm","Huyện Tam Bình","Thị xã Bình Minh","Huyện Trà Ôn","Huyện Bình Tân"]],[26,"Vĩnh Phúc","Tỉnh Vĩnh Phúc",21.3089,105.6049,0,"",["Thành phố Vĩnh Yên","Thành phố Phúc Yên","Huyện Lập Thạch","Huyện Tam Dương","Huyện Tam Đảo","Huyện Bình Xuyên","Huyện Yên Lạc","Huyện Vĩnh Tường","Huyện Sông Lô"]],[15,"Yên Bái","Tỉnh Yên Bái",21.7229,104.9113,0,"",["Thành phố Yên Bái","Thị xã Nghĩa Lộ","Huyện Lục Yên","Huyện Văn Yên","Huyện Mù Căng Chải","Huyện Trấn Yên","Huyện Trạm Tấu","Huyện Văn Chấn","Huyện Yên Bình"]]];

export const VN_PROVINCES: readonly VnProvinceEntry[] = RAW_VN_PROVINCES.map(
  ([code, name, fullName, lat, lon, featured, aliases, districts]) => ({
    code,
    name,
    fullName,
    lat,
    lon,
    featured: featured === 1,
    aliases,
    districts,
  }),
);

export function normalizeLocationText(value: string): string {
  return value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

interface IndexedLocationItem {
  readonly match: VnLocationMatch;
  readonly normalizedLabel: string;
  readonly normalizedPrimary: string;
  readonly primaryWords: readonly string[];
  readonly normalizedFull: string;
}

let cachedIndex: IndexedLocationItem[] | null = null;

function getSearchIndex(): readonly IndexedLocationItem[] {
  if (cachedIndex) return cachedIndex;
  const items: IndexedLocationItem[] = [];
  for (const province of VN_PROVINCES) {
    const provPrimary = normalizeLocationText(province.name);
    const provNorm = normalizeLocationText(`${province.name} ${province.fullName} ${province.aliases}`);
    items.push({
      match: {
        label: province.name,
        subtitle: `${province.fullName} · ${province.districts.length} quận/huyện`,
        provinceName: province.name,
        lat: province.lat,
        lon: province.lon,
        isProvince: true,
      },
      normalizedLabel: provPrimary,
      normalizedPrimary: provPrimary,
      primaryWords: provPrimary.split(' ').filter(Boolean),
      normalizedFull: provNorm,
    });
    for (const district of province.districts) {
      const label = `${district}, ${province.name}`;
      const districtShort = district
        .replace(/^(?:Quận|Huyện|Thị xã|Thành phố)\s+/i, '')
        .trim();
      const distPrimary = normalizeLocationText(`${districtShort} ${district}`);
      items.push({
        match: {
          label,
          subtitle: province.fullName,
          provinceName: province.name,
          districtName: district,
          lat: province.lat,
          lon: province.lon,
          isProvince: false,
        },
        normalizedLabel: normalizeLocationText(label),
        normalizedPrimary: distPrimary,
        primaryWords: normalizeLocationText(districtShort).split(' ').filter(Boolean),
        normalizedFull: normalizeLocationText(`${district} ${districtShort} ${province.name} ${province.fullName} ${province.aliases}`),
      });
    }
  }
  cachedIndex = items;
  return items;
}

export function searchVnLocations(query: string, limit = 60): VnLocationMatch[] {
  const normQuery = normalizeLocationText(query);
  if (!normQuery) return [];
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  const scored: Array<{ score: number; match: VnLocationMatch }> = [];
  for (const item of getSearchIndex()) {
    if (!tokens.every((token) => item.normalizedFull.includes(token))) continue;
    let score = item.match.isProvince ? 10 : 0;
    if (item.normalizedLabel === normQuery || item.normalizedPrimary === normQuery) {
      score += 120;
    } else if (item.normalizedPrimary.startsWith(normQuery) || item.normalizedLabel.startsWith(normQuery)) {
      score += 70;
    } else if (item.normalizedPrimary.includes(normQuery)) {
      score += 45;
    }

    let primaryWordHits = 0;
    for (const token of tokens) {
      if (item.primaryWords.includes(token)) {
        score += 25;
        primaryWordHits++;
      } else if (item.primaryWords.some((word) => word.startsWith(token))) {
        score += 14;
        primaryWordHits++;
      }
    }
    if (primaryWordHits === item.primaryWords.length && item.primaryWords.length > 0) {
      score += 35;
    }

    scored.push({ score, match: item.match });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.match.isProvince !== b.match.isProvince) return a.match.isProvince ? -1 : 1;
    return a.match.label.localeCompare(b.match.label, 'vi');
  });

  return scored.slice(0, limit).map((entry) => entry.match);
}

export function findVnProvinceByLocation(text: string): VnProvinceEntry | null {
  const norm = normalizeLocationText(text);
  if (!norm) return null;
  for (const province of VN_PROVINCES) {
    const nameNorm = normalizeLocationText(province.name);
    if (nameNorm && norm.includes(nameNorm)) return province;
    const fullNorm = normalizeLocationText(province.fullName);
    if (fullNorm && norm.includes(fullNorm)) return province;
  }
  return null;
}
