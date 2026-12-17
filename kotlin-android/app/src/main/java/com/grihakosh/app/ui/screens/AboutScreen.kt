package com.grihakosh.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors

@Composable
fun AboutScreen() {
    CardContainer(
        modifier = Modifier.fillMaxWidth(),
        cornerRadius = 16.dp,
        contentPadding = 22.dp
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(GkColors.TealSoft70),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Outlined.Info,
                    contentDescription = null,
                    tint = GkColors.Teal700,
                    modifier = Modifier.size(24.dp)
                )
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = "গৃহকোষ",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = GkColors.Slate900
                    )
                    Text(
                        text = "Version 1.0",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        color = GkColors.Teal700
                    )
                }
                Text(
                    text = "পারিবারিক বাজেট ও দৈনিক খরচের সমন্বিত হিসাব",
                    fontSize = 12.5.sp,
                    color = GkColors.Slate500
                )
            }
        }

        Spacer(modifier = Modifier.height(18.dp))

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(GkColors.Slate50)
                .border(1.dp, GkColors.Slate200, RoundedCornerShape(12.dp))
                .padding(16.dp)
        ) {
            Text(
                text = "This \"Family Budget\" app is designed by ANUPAM HALDER, Keshabpur, Jashore.",
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = GkColors.Slate800,
                lineHeight = 21.sp
            )
        }
    }
}
