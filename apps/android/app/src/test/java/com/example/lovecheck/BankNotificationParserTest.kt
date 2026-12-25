package com.example.lovecheck

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BankNotificationParserTest {

    @Test
    fun parsesMbBankIncomingTransferWithPrefix() {
        val res = BankNotificationParser.parse(
            packageName = "com.mbmobile",
            title = "Thông báo biến động số dư",
            text = "TK 0987654321 | GD: +200,000 VND lúc 14:25 | SD: 5,200,000 VND | ND: HEO H1 A4K Di Da Lat",
            prefix = "HEO",
            strictPrefix = true,
            postTimeMs = 1_766_000_000_000L,
        )
        assertTrue(res.matched)
        assertEquals("MB Bank", res.bankName)
        assertEquals(200_000L, res.amount)
        assertTrue(res.content.contains("HEO H1 A4K"))
        assertNotNull(res.rawHash)
    }

    @Test
    fun parsesVietcombankAndTechcombankIncoming() {
        val vcb = BankNotificationParser.parse(
            packageName = "com.VCB",
            title = "Biến động số dư",
            text = "Số dư TK VCB 1017588888 +1,500,000 VND lúc 09:10. Nội dung: MBVCB.8899 HEO DALAT B9M thuong",
            prefix = "HEO",
            strictPrefix = true,
        )
        assertTrue(vcb.matched)
        assertEquals(1_500_000L, vcb.amount)

        val tcb = BankNotificationParser.parse(
            packageName = "vn.com.techcombank.bb.app",
            title = "Tài khoản nhận tiền",
            text = "+ 500,000 VND vào TK 190366668888. Lời nhắn: HEO PQ A2K ve may bay",
            prefix = "HEO",
            strictPrefix = true,
        )
        assertTrue(tcb.matched)
        assertEquals(500_000L, tcb.amount)
    }

    @Test
    fun parsesMomoAndCakeIncomingWhenDedicatedAccountMode() {
        val momo = BankNotificationParser.parse(
            packageName = "com.mservice.momotransfer",
            title = "Nhận tiền thành công",
            text = "Bạn vừa nhận được 150.000đ từ THUY HA chuyển tiền uống trà sữa",
            prefix = "HEO",
            strictPrefix = false,
        )
        assertTrue(momo.matched)
        assertEquals(150_000L, momo.amount)

        val cake = BankNotificationParser.parse(
            packageName = "xyz.be.cake",
            title = "Biến động số dư",
            text = "Tài khoản Cake được cộng 300,000 VND. Nội dung: Gop quy chung",
            prefix = "HEO",
            strictPrefix = false,
        )
        assertTrue(cake.matched)
        assertEquals(300_000L, cake.amount)
    }

    @Test
    fun rejectsPersonalTransferWithoutPrefixInSafeMode() {
        val res = BankNotificationParser.parse(
            packageName = "com.mbmobile",
            title = "Biến động số dư",
            text = "TK 0987654321 | GD: +15,000,000 VND | ND: CONG TY THANH TOAN LUONG THANG 12",
            prefix = "HEO",
            strictPrefix = true,
        )
        assertFalse(res.matched)
    }

    @Test
    fun rejectsOtpAdsAndOutgoingTransfers() {
        val otp = BankNotificationParser.parse(
            packageName = "com.VCB",
            title = "Smart OTP",
            text = "Mã xác thực OTP cho giao dịch +500,000 VND là 882910. Không chia sẻ cho ai.",
            prefix = "HEO",
            strictPrefix = false,
        )
        assertFalse(otp.matched)

        val outgoing = BankNotificationParser.parse(
            packageName = "com.mbmobile",
            title = "Biến động số dư",
            text = "TK 0987654321 | GD: -200,000 VND lúc 18:00 | ND: HEO H1 A4K",
            prefix = "HEO",
            strictPrefix = false,
        )
        assertFalse(outgoing.matched)

        val promo = BankNotificationParser.parse(
            packageName = "com.mservice.momotransfer",
            title = "Ưu đãi đặc biệt",
            text = "Nhận ngay voucher khuyến mãi 50.000đ khi thanh toán hóa đơn!",
            prefix = "HEO",
            strictPrefix = false,
        )
        assertFalse(promo.matched)
    }

    @Test
    fun computesStableHashWithinSameMinuteBucket() {
        val h1 = BankNotificationParser.computeDedupHash("com.mbmobile", 200_000L, "HEO H1 A4K", 1_766_000_010_000L)
        val h2 = BankNotificationParser.computeDedupHash("com.mbmobile", 200_000L, "heo  h1 a4k", 1_766_000_025_000L)
        assertEquals(h1, h2)
    }
}
