package com.grihakosh.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.ui.components.GkAlertBanner
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors

@Composable
fun AuthGateScreen(
    isOnline: Boolean,
    loading: Boolean,
    errorMsg: String?,
    onGoogleSignInClick: () -> Unit,
    onContinueWithoutLogin: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(GkColors.BgCanvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "গৃহকোষ",
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                color = GkColors.Slate900
            )
            IconButton(onClick = onContinueWithoutLogin) {
                Icon(
                    imageVector = Icons.Outlined.Close,
                    contentDescription = "বন্ধ করুন",
                    tint = GkColors.Slate500
                )
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Main Hero + Sign-In Card
        Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Text(
                text = "পারিবারিক আয়, বাজেট ও দৈনিক খরচের সমন্বিত হিসাব",
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
                color = GkColors.Teal700
            )
            Text(
                text = "প্রতিটি মাসের বাজেট সাজিয়ে রাখুন, অ্যাকাউন্ট থেকে দৈনিক খরচের স্বচ্ছ ম্যাপ দেখুন",
                fontSize = 24.sp,
                fontWeight = FontWeight.Bold,
                color = GkColors.Slate900,
                lineHeight = 31.sp
            )
            Text(
                text = "ব্যাংক, ক্যাশ বা মোবাইল ওয়ালেটের ব্যালেন্স যুক্ত করুন। দৈনিক কোনো খরচ যোগ করলে সাথে সাথেই নির্ধারিত অ্যাকাউন্ট থেকে টাকা সমন্বয় হবে এবং হোম পেজের খরচের ম্যাপে তা দৃশ্যমান হবে।",
                fontSize = 14.sp,
                color = GkColors.Slate600,
                lineHeight = 21.sp
            )

            // 3 Feature highlights
            FeatureMiniCard(
                icon = Icons.Outlined.CalendarMonth,
                title = "মাসিক বাজেট প্ল্যান",
                body = "যেকোনো মাসের খাতভিত্তিক বাজেট তৈরি ও সংরক্ষণ।"
            )
            FeatureMiniCard(
                icon = Icons.Outlined.AccountBalanceWallet,
                title = "স্বয়ংক্রিয় অ্যাকাউন্ট সমন্বয়",
                body = "দৈনিক খরচ যোগ করলেই অ্যাকাউন্ট থেকে টাকা কাটে।"
            )
            FeatureMiniCard(
                icon = Icons.Outlined.Map,
                title = "হোম পেজে খরচের ম্যাপ",
                body = "খাত, তারিখ ও স্থানভিত্তিক খরচের পূর্ণাঙ্গ চিত্র।"
            )

            // Sign-In Card
            CardContainer(
                modifier = Modifier.fillMaxWidth(),
                cornerRadius = 16.dp,
                contentPadding = 22.dp
            ) {
                Text(
                    text = "আপনার পারিবারিক হিসাব শুরু করুন",
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold,
                    color = GkColors.Slate900
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "আপনার সকল মাসের বাজেট, অ্যাকাউন্ট ব্যালেন্স এবং দৈনিক খরচ অফলাইন ও ক্লাউডে নিরাপদে সংরক্ষিত থাকবে।",
                    fontSize = 13.5.sp,
                    color = GkColors.Slate600,
                    lineHeight = 20.sp
                )
                Spacer(modifier = Modifier.height(16.dp))

                if (!isOnline) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(GkColors.Amber50)
                            .border(1.dp, GkColors.Amber200, RoundedCornerShape(8.dp))
                            .padding(12.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.WifiOff,
                            contentDescription = null,
                            tint = GkColors.Amber700,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "বর্তমানে অফলাইনে আছেন। প্রথমবার Google লগইন করতে ইন্টারনেট সংযোগ প্রয়োজন — একবার লগইন করলে পরবর্তীতে অফলাইনেও অ্যাপ চলবে।",
                            fontSize = 12.sp,
                            color = GkColors.Amber800,
                            lineHeight = 17.sp
                        )
                    }
                    Spacer(modifier = Modifier.height(14.dp))
                }

                if (!errorMsg.isNullOrBlank()) {
                    GkAlertBanner(text = errorMsg, isError = true)
                    Spacer(modifier = Modifier.height(14.dp))
                }

                Surface(
                    onClick = onGoogleSignInClick,
                    enabled = !loading,
                    shape = RoundedCornerShape(12.dp),
                    color = GkColors.White,
                    border = BorderStroke(1.dp, GkColors.Slate300),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 13.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "G",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.ExtraBold,
                            color = GkColors.Teal700
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = if (loading) "প্রবেশ করা হচ্ছে..." else "Sign in with Google",
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = GkColors.Slate800
                        )
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                Surface(
                    onClick = onContinueWithoutLogin,
                    enabled = !loading,
                    shape = RoundedCornerShape(12.dp),
                    color = GkColors.Slate100,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 11.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "লগইন ছাড়াই ব্যবহার করুন",
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Medium,
                            color = GkColors.Slate700
                        )
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "শুধুমাত্র আপনিই আপনার পরিবারের আর্থিক তথ্য দেখতে ও পরিবর্তন করতে পারবেন।",
                    fontSize = 12.sp,
                    color = GkColors.Slate500,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        Spacer(modifier = Modifier.height(20.dp))
        HorizontalDivider(color = GkColors.Slate200)
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(text = "গৃহকোষ · পারিবারিক বাজেট ও খরচের ম্যাপ", fontSize = 11.5.sp, color = GkColors.Slate500)
            Text(text = "সুরক্ষিত ক্লাউড সংরক্ষণ", fontSize = 11.5.sp, color = GkColors.Slate500)
        }
    }
}

@Composable
private fun FeatureMiniCard(
    icon: ImageVector,
    title: String,
    body: String
) {
    CardContainer(modifier = Modifier.fillMaxWidth(), cornerRadius = 12.dp, contentPadding = 14.dp) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = GkColors.Teal700,
            modifier = Modifier.size(20.dp)
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = title,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = GkColors.Slate900
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = body,
            fontSize = 12.sp,
            color = GkColors.Slate500,
            lineHeight = 17.sp
        )
    }
}
