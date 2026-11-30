export type RandomCategory = 'questions' | 'snap' | 'today' | 'food' | 'universe';

export interface RandomCategoryMeta {
  category: RandomCategory;
  icon: string;
  label: string;
  description: string;
}

export interface RandomPromptItem {
  prompt: string;
  detail?: string;
  dishId?: string;
  dishPlace?: string;
}

export const RANDOM_CATEGORIES: RandomCategoryMeta[] = [
  {
    category: 'questions',
    icon: '💬',
    label: 'Câu hỏi tình yêu',
    description: 'Khám phá nhau qua những câu hỏi thú vị',
  },
  {
    category: 'snap',
    icon: '📸',
    label: 'Thử thách ảnh',
    description: 'Chụp ảnh theo gợi ý ngẫu nhiên',
  },
  {
    category: 'today',
    icon: '🌟',
    label: 'Hôm nay của bạn',
    description: 'Kể về ngày hôm nay của bạn',
  },
  {
    category: 'food',
    icon: '🍜',
    label: 'Ăn gì hôm nay?',
    description: 'Gợi ý món ăn cho cả hai',
  },
  {
    category: 'universe',
    icon: '🌌',
    label: 'Vũ trụ nói gì',
    description: 'Lời nhắn từ vũ trụ dành cho đôi bạn',
  },
];

export const RANDOM_PROMPTS: Record<RandomCategory, RandomPromptItem[]> = {
  questions: [
    { prompt: 'Kỷ niệm đáng nhớ nhất của bạn với người ấy là gì?', detail: 'Hãy kể chi tiết nhé!' },
    { prompt: 'Nếu được đi du lịch cùng nhau, bạn muốn đến đâu?', detail: 'Chia sẻ lý do tại sao bạn chọn nơi đó' },
    { prompt: 'Điều gì ở người ấy khiến bạn ngưỡng mộ nhất?', detail: 'Hãy thành thật và cụ thể nhé' },
    { prompt: 'Bữa tối lãng mạn mơ ước của bạn trông như thế nào?', detail: 'Địa điểm, món ăn, không gian...' },
    { prompt: 'Bạn thích nhất khi làm gì cùng nhau?', detail: 'Hoạt động, sở thích chung...' },
    { prompt: 'Khi bạn buồn, người ấy thường làm gì để bạn cảm thấy tốt hơn?', detail: 'Chia sẻ cảm xúc của bạn' },
    { prompt: 'Bạn ước mơ sẽ làm điều gì cùng người ấy trong 5 năm tới?', detail: 'Kế hoạch tương lai của các bạn' },
    { prompt: 'Điều gì khiến bạn cười nhiều nhất khi ở cạnh người ấy?', detail: 'Hãy kể câu chuyện buồn cười nhé' },
    { prompt: 'Bạn đã học được gì từ mối quan hệ này?', detail: 'Những bài học quý giá' },
    { prompt: 'Khoảnh khắc nào bạn cảm thấy yêu người ấy nhiều nhất?', detail: 'Khoảnh khắc bình thường hay đặc biệt?' },
    { prompt: 'Nếu hôm nay là ngày cuối cùng, bạn muốn nói gì với người ấy?', detail: 'Hãy can đảm nói ra nhé' },
    { prompt: 'Bạn mô tả tình yêu của mình bằng một màu sắc?', detail: 'Và tại sao lại là màu đó?' },
    { prompt: 'Bài hát nào gợi nhớ cho bạn về người ấy?', detail: 'Hãy chia sẻ bài hát và lý do' },
    { prompt: 'Điều nhỏ nhặt nào người ấy làm khiến bạn hạnh phúc?', detail: 'Đôi khi điều nhỏ lại có ý nghĩa lớn' },
    { prompt: 'Bạn muốn người ấy biết điều gì mà chưa dám nói?', detail: 'Đây là cơ hội để bày tỏ' },
    { prompt: 'Nếu bạn là một cuốn sách, người ấy sẽ là chương nào?', detail: 'Hãy giải thích sự so sánh của bạn' },
    { prompt: 'Truyền thống hoặc thói quen nào bạn muốn tạo ra cùng người ấy?', detail: 'Hàng tuần, hàng tháng, hàng năm...' },
    { prompt: 'Khi xa nhau, bạn nhớ gì nhất về người ấy?', detail: 'Mùi hương, nụ cười, giọng nói...' },
    { prompt: 'Điều gì khiến mối quan hệ của bạn trở nên đặc biệt?', detail: 'So với những mối quan hệ khác' },
    { prompt: 'Bạn muốn có thêm những trải nghiệm gì với người ấy?', detail: 'Những điều chưa làm nhưng muốn thử' },
  ],
  snap: [
    { prompt: 'Chụp ảnh bầu trời ngay lúc này', detail: 'Dù nắng hay mưa, hãy capture khoảnh khắc này' },
    { prompt: 'Chụp ảnh đôi tay của bạn', detail: 'Đôi tay nói lên rất nhiều điều' },
    { prompt: 'Chụp ảnh góc yêu thích trong phòng', detail: 'Nơi bạn thường ngồi thư giãn' },
    { prompt: 'Chụp ảnh món đồ mang lại may mắn cho bạn', detail: 'Vật kỷ niệm, phụ kiện, hoặc bất cứ thứ gì' },
    { prompt: 'Chụp ảnh selfie với nụ cười thật tươi', detail: 'Không cần filter, hãy tự nhiên nhé!' },
    { prompt: 'Chụp ảnh khung cảnh ngoài cửa sổ', detail: 'Thế giới bên ngoài từ góc nhìn của bạn' },
    { prompt: 'Chụp ảnh thứ màu đỏ gần bạn nhất', detail: 'Tìm kiếm màu của tình yêu xung quanh' },
    { prompt: 'Chụp ảnh nơi bạn đang ngồi', detail: 'Bối cảnh của khoảnh khắc này' },
    { prompt: 'Chụp ảnh đồ uống của bạn lúc này', detail: 'Cà phê, trà, hay nước lọc?' },
    { prompt: 'Chụp ảnh bóng của bạn', detail: 'Hãy sáng tạo với bóng nắng' },
    { prompt: 'Chụp ảnh thứ đang làm bạn cười', detail: 'Chia sẻ nụ cười với người ấy' },
    { prompt: 'Chụp ảnh đôi giày bạn đang đi', detail: 'Đôi giày kể câu chuyện của ngày hôm nay' },
    { prompt: 'Chụp ảnh món ăn/đồ uống bạn vừa có', detail: 'Food photography thôi nào!' },
    { prompt: 'Chụp ảnh biểu cảm khuôn mặt lúc này', detail: 'Honest feeling, no filter' },
    { prompt: 'Chụp ảnh thứ bạn đang đọc/xem', detail: 'Sách, điện thoại, hay TV?' },
  ],
  today: [
    { prompt: 'Hôm nay bạn đã ăn gì ngon nhất?', detail: 'Kể về bữa ăn đặc biệt của ngày' },
    { prompt: 'Điều tuyệt vời nhất xảy ra hôm nay là gì?', detail: 'Dù nhỏ hay lớn, hãy chia sẻ' },
    { prompt: 'Hôm nay bạn cảm thấy thế nào?', detail: 'Thành thật về cảm xúc của bạn' },
    { prompt: 'Bạn đã học được gì mới hôm nay?', detail: 'Kiến thức, kỹ năng, hay bài học cuộc sống' },
    { prompt: 'Người nào khiến bạn vui nhất hôm nay?', detail: 'Và họ đã làm gì?' },
    { prompt: 'Thời tiết hôm nay ảnh hưởng đến tâm trạng bạn thế nào?', detail: 'Nắng, mưa, hay mây mù?' },
    { prompt: 'Bạn đã hoàn thành được điều gì hôm nay?', detail: 'Dù nhỏ cũng đáng tự hào' },
    { prompt: 'Có điều gì khiến bạn stress hôm nay không?', detail: 'Chia sẻ để cảm thấy nhẹ hơn' },
    { prompt: 'Bài hát nào bạn đã nghe nhiều nhất hôm nay?', detail: 'Và cảm xúc khi nghe bài đó?' },
    { prompt: 'Hôm nay bạn mặc gì? Mô tả outfit của bạn', detail: 'Thời trang của ngày hôm nay' },
    { prompt: 'Bạn đã nghĩ đến người ấy vào lúc nào hôm nay?', detail: 'Khoảnh khắc đó như thế nào?' },
    { prompt: 'Nếu hôm nay là một màu, nó sẽ là màu gì?', detail: 'Và tại sao?' },
    { prompt: 'Bạn đã giúp đỡ ai hôm nay chưa?', detail: 'Một hành động tử tế nhỏ thôi' },
    { prompt: 'Điều bạn mong chờ nhất cho ngày mai?', detail: 'Kế hoạch hay hy vọng gì?' },
    { prompt: 'Bạn đã tự thưởng cho mình điều gì hôm nay?', detail: 'Vì đã cố gắng hết sức' },
  ],
  food: [
    // 36 món Việt từ vnlogos (kèm dishId + dishPlace, lời gợi ý tự nhiên cho hai đứa)
    {
      dishId: 'pho-bo',
      dishPlace: 'Hà Nội',
      prompt: 'Đi làm hai bát phở bò nóng hổi không?',
      detail: 'Nước phở thơm mùi quế hồi, gọi bát tái chín thêm quẩy giòn ngồi xì xụp cạnh nhau là ấm bụng liền.',
    },
    {
      dishId: 'bun-cha',
      dishPlace: 'Hà Nội',
      prompt: 'Trưa nay rủ nhau đi ăn bún chả Hà Nội nhé!',
      detail: 'Chả nướng than thơm lừng chấm ngập bát mắm đu đủ chua ngọt, thêm đĩa nem cua bể chia đôi nữa là hết sẩy.',
    },
    {
      dishId: 'bun-thang',
      dishPlace: 'Hà Nội',
      prompt: 'Đổi gió bằng bát bún thang thanh nhẹ nha',
      detail: 'Nước dùng gà trong veo, trứng thái chỉ vàng ươm với giò lụa, gà xé tinh tế cho ngày hai đứa ngán đồ dầu mỡ.',
    },
    {
      dishId: 'cha-ca-la-vong',
      dishPlace: 'Phố Chả Cá, Hà Nội',
      prompt: 'Tối nay đi ăn chả cá Lã Vọng xèo xèo đi!',
      detail: 'Chảo cá lăng vàng ươm đảo ngập thì là với hành hoa, thêm bún rối và lạc rang vừa ăn vừa trò chuyện cực hợp.',
    },
    {
      dishId: 'banh-cuon',
      dishPlace: 'Thanh Trì, Hà Nội',
      prompt: 'Sáng thảnh thơi đi ăn bánh cuốn nóng cùng nhau',
      detail: 'Lớp bánh mềm mướt rắc hành phi giòn rụm, gắp miếng chả quế chấm nước mắm ấm dịu nhẹ đầu ngày.',
    },
    {
      dishId: 'bun-dau-mam-tom',
      dishPlace: 'Hà Nội',
      prompt: 'Gọi một mẹt bún đậu mắm tôm đầy ắp cho hai đứa!',
      detail: 'Đậu mơ rán giòn nóng bỏng tay, chả cốm dẻo thơm, vắt quất đánh bông bát mắm tôm ăn chung mới đúng bài.',
    },
    {
      dishId: 'banh-chung',
      dishPlace: 'Đồng bằng Bắc Bộ',
      prompt: 'Làm đĩa bánh chưng rán giòn cạnh cho ngày se lạnh',
      detail: 'Vỏ nếp rán vàng giòn rụm mà bên trong đỗ xanh thịt tiêu vẫn dẻo mềm, ăn kèm dưa hành chua dịu cực cuốn.',
    },
    {
      dishId: 'nem-ran',
      dishPlace: 'Hà Nội',
      prompt: 'Vào bếp cuốn nem rán giòn rụm cùng nhau tối nay!',
      detail: 'Một đứa trộn nhân mộc nhĩ miến dong, một đứa khéo tay cuốn rồi rán vàng ươm chấm mắm chua ngọt.',
    },
    {
      dishId: 'xoi-xeo',
      dishPlace: 'Hà Nội',
      prompt: 'Gói xôi xéo hành phi béo bùi cho bữa sáng gọn nhẹ',
      detail: 'Nếp cái dẻo vàng ươm phủ đậu xanh nắm tơi mịn và thật nhiều hành phi mỡ gà thơm nức mũi.',
    },
    {
      dishId: 'ca-phe-trung',
      dishPlace: 'Phố cổ Hà Nội',
      prompt: 'Tìm một góc quán nhỏ nhâm nhi tách cà phê trứng nhé',
      detail: 'Lớp kem trứng bông mịn béo ngậy quyện vị cà phê đắng nhẹ bên dưới, ngồi sát nhau nghe nhạc thì hết ý.',
    },
    {
      dishId: 'banh-da-cua',
      dishPlace: 'Hải Phòng',
      prompt: 'Thèm một bát bánh đa cua Hải Phòng đầy ụ topping!',
      detail: 'Sợi bánh đa đỏ dai mềm, gạch cua béo thơm cùng chả lá lốt và bề bề, thêm chút chí chương cay nồng đúng vị đất Cảng.',
    },
    {
      dishId: 'cha-muc',
      dishPlace: 'Hạ Long, Quảng Ninh',
      prompt: 'Ăn xôi trắng chả mực giã tay Hạ Long giòn sần sật nha',
      detail: 'Miếng chả mực vàng ruộm thơm mùi biển, cắn sần sật chấm tương ớt ăn kèm xôi nếp nóng dẻo cực đưa miệng.',
    },
    {
      dishId: 'bun-bo-hue',
      dishPlace: 'Huế',
      prompt: 'Đi xì xụp tô bún bò Huế đậm đà cay thơm thôi!',
      detail: 'Nước lèo dậy mùi sả ruốc, bắp bò mềm với viên chả cua ngọt lịm, vắt miếng chanh thêm rau chuối bào là tỉnh cả người.',
    },
    {
      dishId: 'mi-quang',
      dishPlace: 'Quảng Nam',
      prompt: 'Đổi vị bữa nay với tô mì Quảng tôm thịt trứng cút',
      detail: 'Sợi mì dẻo chan xăm xắp nước nhân đậm vị, bẻ miếng bánh tráng mè nướng giòn tan ăn kèm rau sống tươi rói.',
    },
    {
      dishId: 'cao-lau',
      dishPlace: 'Hội An',
      prompt: 'Thưởng thức tô cao lầu Hội An chuẩn vị phố cổ',
      detail: 'Sợi mì vàng dai đặc trưng trộn thịt xá xíu thơm mềm, tóp mỡ giòn rụm và rau trà quế thơm mát.',
    },
    {
      dishId: 'banh-beo',
      dishPlace: 'Huế',
      prompt: 'Gọi khay bánh bèo chén Huế ngồi cạo từng chén nhỏ xinh',
      detail: 'Bánh bột gạo mềm mịn rắc tôm chấy đỏ cam, tóp mỡ hành lá rồi chan nước mắm ngọt dịu, thi xem ai ăn nhiều chén hơn!',
    },
    {
      dishId: 'banh-bot-loc',
      dishPlace: 'Huế',
      prompt: 'Nhâm nhi đĩa bánh bột lọc Huế dai trong veo nóng hổi',
      detail: 'Lớp vỏ lọc dẻo dai ôm trọn con tôm rim thịt ba chỉ đậm vị, chấm nước mắm ớt xanh cay xuýt xoa.',
    },
    {
      dishId: 'com-hen',
      dishPlace: 'Cồn Hến, Huế',
      prompt: 'Thử món cơm hến xứ Huế dân dã mà gây thương nhớ',
      detail: 'Cơm nguội trộn hến xào thơm ngọt, dọc mùng, đậu phộng rang giòn và chút mắm ruốc dậy mùi ăn một lần là ghiền.',
    },
    {
      dishId: 'nem-lui',
      dishPlace: 'Huế',
      prompt: 'Đi cuốn nem lụi nướng sả chấm sốt đậu phộng béo bùi!',
      detail: 'Nem nướng thơm lừng trên sả cây, cuốn bánh tráng cùng chuối chát, khế chua, dưa leo rồi chấm nước lèo sánh mịn.',
    },
    {
      dishId: 'banh-mi-hoi-an',
      dishPlace: 'Hội An',
      prompt: 'Mỗi đứa một ổ bánh mì Hội An vỏ giòn nhân ngập tràn',
      detail: 'Ổ bánh nóng giòn rụm kẹp pate béo thơm, thịt xíu, chả lụa, rau răm và sốt chan đậm đà cắn một miếng là mê.',
    },
    {
      dishId: 'banh-can',
      dishPlace: 'Phan Rang, Ninh Thuận',
      prompt: 'Ngồi cạnh lò đất chờ mẻ bánh căn nướng nóng giòn nhé',
      detail: 'Bánh căn trứng tôm mực vừa cạy khỏi khuôn còn bốc khói, thả ngập vào chén nước mắm xoài băm xíu mại ấm bụng.',
    },
    {
      dishId: 'bun-cha-ca',
      dishPlace: 'Đà Nẵng',
      prompt: 'Làm tô bún chả cá Đà Nẵng ngọt thanh dịu bụng nào',
      detail: 'Nước dùng ninh cá với bí đỏ, măng tươi chua dịu, chả cá thu dai ngọt ăn sáng hay ăn tối đều nhẹ nhàng.',
    },
    {
      dishId: 'com-ga',
      dishPlace: 'Hội An · Tam Kỳ',
      prompt: 'Hôm nay hẹn nhau đĩa cơm gà xé vàng ươm nhé!',
      detail: 'Hạt cơm nấu nước luộc gà dẻo thơm, gà ta xé bóp hành tây rau răm chua nhẹ kèm chén súp nóng ấm.',
    },
    {
      dishId: 'banh-trang-cuon-thit-heo',
      dishPlace: 'Đà Nẵng',
      prompt: 'Cuốn bánh tráng thịt heo hai đầu da chấm mắm nêm thôi!',
      detail: 'Thịt luộc thái lát mỏng cuốn đẫm mười mấy loại rau rừng tươi mát, chấm chén mắm nêm dứa ớt thơm nồng.',
    },
    {
      dishId: 'com-tam',
      dishPlace: 'Sài Gòn',
      prompt: 'Ghé quán cơm tấm sườn bì chả trứng ốp la chuẩn Sài Gòn!',
      detail: 'Miếng sườn nướng mật ong cháy cạnh thơm phức, xắn lòng đào trứng ốp la quyện mỡ hành và nước mắm kẹo ngọt dịu.',
    },
    {
      dishId: 'banh-xeo',
      dishPlace: 'Miền Tây',
      prompt: 'Rủ nhau đi ăn bánh xèo miền Tây vành giòn rụm nha!',
      detail: 'Chiếc bánh vàng ươm to bằng cái mẹt ngập tôm thịt giá đỗ, gói gọn trong lá cải xanh chấm nước mắm chua ngọt.',
    },
    {
      dishId: 'goi-cuon',
      dishPlace: 'Sài Gòn',
      prompt: 'Nhẹ bụng với đĩa gỏi cuốn tôm thịt chấm tương đen đậu phộng',
      detail: 'Cuốn bánh tráng căng tròn lộ hàng tôm đỏ au, bún tươi và hẹ xanh, vừa thanh mát vừa dễ làm cùng nhau ở nhà.',
    },
    {
      dishId: 'hu-tieu-nam-vang',
      dishPlace: 'Sài Gòn',
      prompt: 'Tô hủ tiếu Nam Vang khô hay nước cho bữa nay đây?',
      detail: 'Sợi hủ tiếu dai trộn sốt đậm đà kèm tôm tươi, thịt băm, trứng cút và chén nước súp ngọt xương rắc tỏi phi thơm.',
    },
    {
      dishId: 'banh-khot',
      dishPlace: 'Vũng Tàu',
      prompt: 'Chia nhau đĩa bánh khọt Vũng Tàu giòn tan béo cốt dừa',
      detail: 'Chiếc bánh nhỏ xinh viền giòn rụm, bên trên là tôm tươi và tôm cháy đỏ cam, cuốn rau sống chấm mắm ngọt cực vui miệng.',
    },
    {
      dishId: 'lau-mam',
      dishPlace: 'Cần Thơ · miền Tây',
      prompt: 'Nồi lẩu mắm miền Tây nghi ngút khói cho buổi tối quây quần',
      detail: 'Nước lẩu đậm đà thơm sả ớt nhúng cá, tôm, mực tươi cùng rổ bông điên điển, bông súng, rau đắng xanh mướt.',
    },
    {
      dishId: 'ca-loc-nuong-trui',
      dishPlace: 'Đồng bằng sông Cửu Long',
      prompt: 'Đổi bữa dân dã với món cá lóc nướng trui cuốn bánh tráng',
      detail: 'Thịt cá nướng thơm khói ngọt chắc, rưới mỡ hành đậu phộng cuốn cùng bún tươi, chuối chát, dưa leo chấm mắm me.',
    },
    {
      dishId: 'ca-kho-to',
      dishPlace: 'Miền Tây',
      prompt: 'Bữa cơm nhà ấm cúng với tộ cá kho tiêu kẹo sánh nhé',
      detail: 'Cá kho màu cánh gián béo ngậy tóp mỡ, cay thơm tiêu xanh hành lá, xới bát cơm trắng nóng ăn chung là vét sạch nồi.',
    },
    {
      dishId: 'banh-canh-cua',
      dishPlace: 'Sài Gòn',
      prompt: 'Xế chiều đi ăn tô bánh canh cua nóng sánh ấm bụng nha',
      detail: 'Sợi bánh canh bột lọc trơn mềm trong nước súp sánh đậm, đầy thịt cua gỡ, chả cua và quẩy giòn thấm sốt.',
    },
    {
      dishId: 'che-ba-mau',
      dishPlace: 'Sài Gòn',
      prompt: 'Tráng miệng ngọt ngào bằng hai ly chè ba màu mát lạnh!',
      detail: 'Đậu đỏ bùi, đậu xanh mịn, sương sa lá dứa thơm mát chan ngập nước cốt dừa béo ngậy giải nhiệt ngày nắng.',
    },
    {
      dishId: 'banh-tet',
      dishPlace: 'Nam Bộ',
      prompt: 'Cắt khoanh bánh tét Nam Bộ dẻo thơm ăn kèm củ kiệu nhé',
      detail: 'Lớp nếp xanh lá dứa ôm nhân đậu xanh thịt mỡ béo bùi, dù ăn trực tiếp hay chiên vàng đều ấm vị gia đình.',
    },
    {
      dishId: 'ca-phe-sua-da',
      dishPlace: 'Sài Gòn',
      prompt: 'Hẹn hò giản dị bên hai ly cà phê sữa đá mát lạnh nào',
      detail: 'Cà phê phin đậm thơm khuấy đều sữa đặc béo ngọt thêm đá mát rượi, ngồi cạnh nhau tám đủ thứ chuyện trên đời.',
    },

    // Giữ nguyên các món quốc tế / tự làm không thuộc bộ 36 món Việt (không có dishId)
    { prompt: 'Thử làm salad trái cây cùng nhau', detail: 'Dưa hấu, dứa, xoài, dâu tây, thêm chút mật ong và bạc hà' },
    { prompt: 'Lẩu thái cho buổi tối lãng mạn', detail: 'Nước dùng chua cay, hải sản tươi, rau xanh, nấm. Ngồi ăn cùng nhau thật ấm cúng' },
    { prompt: 'Cơm rang dưa bò - nhanh và ngon', detail: 'Cơm nguội, dưa cải, thịt bò, trứng, tỏi phi. Đơn giản nhưng đậm đà' },
    { prompt: 'Bơ sữa dừa - món tráng miệng đặc biệt', detail: 'Bơ chín, đường, sữa đặc, nước cốt dừa. Để tủ lạnh 30 phút rồi thưởng thức' },
    { prompt: 'Đặt pizza chia sẻ cùng nhau tối nay', detail: 'Chọn topping yêu thích của cả hai, ăn kèm nước ngọt và phim hay' },
    { prompt: 'Chè khúc bạch - mát lạnh ngọt ngào', detail: 'Hạnh nhân, nước cốt dừa, trái cây tươi. Hoàn hảo cho ngày nắng' },
    { prompt: 'Mì Ý sốt cà chua - lãng mạn kiểu Ý', detail: 'Spaghetti, thịt bò băm, cà chua, tỏi, oregano. Rắc phô mai parmesan' },
    { prompt: 'Súp bí đỏ ấm áp cho buổi tối mưa', detail: 'Bí đỏ, hành tây, tỏi, kem tươi. Xay nhuyễn, ăn với bánh mì nướng' },
    { prompt: 'Thạch sương sáo dừa non giải nhiệt', detail: 'Thạch sương sáo, nước cốt dừa, đường, đá viên. Thanh mát tức thì' },
  ],
  universe: [
    { prompt: 'Vũ trụ nói: Hôm nay hãy gửi một tin nhắn thật ngọt ngào cho người ấy 💝', detail: 'Đừng ngần ngại, tình yêu cần được nói ra' },
    { prompt: 'Năng lượng hôm nay: ☀️ Tích cực và tràn đầy yêu thương', detail: 'Hãy lan tỏa năng lượng này đến người ấy' },
    { prompt: 'Vũ trụ thì thầm: Hãy nhớ lại kỷ niệm đẹp nhất của hai bạn 🌟', detail: 'Chia sẻ kỷ niệm đó với người ấy hôm nay' },
    { prompt: 'Lời tiên tri: Một bất ngờ dễ thương đang chờ bạn 🎁', detail: 'Có thể là từ người ấy, có thể là từ cuộc sống' },
    { prompt: 'Vũ trụ gợi ý: Hãy làm một điều bất ngờ cho người ấy hôm nay 🎊', detail: 'Nhỏ thôi nhưng chân thành' },
    { prompt: 'Thông điệp từ các vì sao: Tình yêu của các bạn rất đặc biệt ✨', detail: 'Hãy trân trọng và chăm sóc nó mỗi ngày' },
    { prompt: 'Vũ trụ nhắc nhở: Đừng quên nói "em yêu anh/anh yêu em" hôm nay ❤️', detail: 'Ba từ đơn giản nhưng có sức mạnh vô cùng lớn' },
    { prompt: 'Năng lượng ngày hôm nay: 🌈 Đầy màu sắc và hạnh phúc', detail: 'Chia sẻ niềm vui này với người ấy' },
    { prompt: 'Vũ trụ dự báo: Buổi tối hôm nay sẽ rất ấm áp 🕯️', detail: 'Hãy dành thời gian quality time cùng nhau' },
    { prompt: 'Lời khuyên từ thiên hà: Hãy lắng nghe người ấy nhiều hơn hôm nay 👂', detail: 'Đôi khi chỉ cần ai đó lắng nghe là đủ' },
    { prompt: 'Vũ trụ thì thầm: Hãy chụp ảnh selfie cùng nhau hôm nay 📸', detail: 'Lưu giữ khoảnh khắc này cho tương lai' },
    { prompt: 'Thông điệp yêu thương: Tình yêu không cần lý do, chỉ cần trái tim 💗', detail: 'Hãy yêu một cách tự do và chân thành' },
    { prompt: 'Vũ trụ báo: Hôm nay là ngày tốt để bắt đầu một truyền thống mới 🌙', detail: 'Một thói quen nhỏ có thể tạo nên kỷ niệm đẹp' },
    { prompt: 'Năng lượng tích cực: Hãy cùng nhau mơ về tương lai 🔮', detail: 'Những giấc mơ chung gắn kết hai người lại' },
    { prompt: 'Vũ trụ kết nối: Dù xa nhau, trái tim luôn cùng nhịp đập 💞', detail: 'Tình yêu vượt qua mọi khoảng cách' },
    { prompt: 'Lời tiên tri ngọt ngào: Nụ cười của người ấy sẽ là điều đẹp nhất bạn thấy hôm nay 😊', detail: 'Hãy làm mọi thứ để mang lại nụ cười đó' },
    { prompt: 'Vũ trụ nhắn gửi: Hãy nấu một bữa ăn đặc biệt tối nay 🍽️', detail: 'Bữa ăn tự tay nấu luôn ngon hơn' },
    { prompt: 'Thông điệp từ ngôi sao: Hãy viết một bức thư tay cho người ấy 📝', detail: 'Trong thời đại số, một bức thư tay rất đặc biệt' },
    { prompt: 'Vũ trụ gợi ý: Nghe nhạc cùng nhau qua điện thoại tối nay 🎵', detail: 'Cùng nghe một bài, dù ở xa cũng như gần' },
    { prompt: 'Năng lượng hôm nay: 🌺 Nồng ấm và dịu dàng như mùa xuân', detail: 'Hãy là mùa xuân trong cuộc đời nhau' },
  ],
};

const FOOD_PROMPT_DISH_BY_PROMPT = new Map<string, { dishId: string; dishPlace?: string }>(
  RANDOM_PROMPTS.food
    .filter((item): item is RandomPromptItem & { dishId: string } => Boolean(item.dishId))
    .map((item) => [item.prompt, { dishId: item.dishId, dishPlace: item.dishPlace }]),
);

export function resolveFoodPromptDishMeta(
  category: string,
  prompt: string,
): { dishId: string; dishPlace?: string } | null {
  if (category !== 'food') return null;
  return FOOD_PROMPT_DISH_BY_PROMPT.get(prompt) ?? null;
}
