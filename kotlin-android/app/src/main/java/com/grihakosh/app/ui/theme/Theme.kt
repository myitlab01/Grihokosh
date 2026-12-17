package com.grihakosh.app.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

object GkColors {
    val BgCanvas = Color(0xFFFFFFFF)
    val White = Color(0xFFFFFFFF)
    val Teal700 = Color(0xFF0F766E)
    val Teal600 = Color(0xFF0D9488)
    val TealSoft = Color(0xFFCCFBF1)
    val TealSoft70 = Color(0xB3CCFBF1)
    val Slate900 = Color(0xFF0F172A)
    val Slate800 = Color(0xFF1E293B)
    val Slate700 = Color(0xFF334155)
    val Slate600 = Color(0xFF475569)
    val Slate500 = Color(0xFF64748B)
    val Slate400 = Color(0xFF94A3B8)
    val Slate300 = Color(0xFFCBD5E1)
    val Slate200 = Color(0xFFE2E8F0)
    val Slate100 = Color(0xFFF1F5F9)
    val Slate50 = Color(0xFFF8FAFC)
    val Red700 = Color(0xFFB91C1C)
    val Red600 = Color(0xFFDC2626)
    val Red200 = Color(0xFFFECACA)
    val Red50 = Color(0xFFFEF2F2)
    val Emerald700 = Color(0xFF047857)
    val Emerald200 = Color(0xFFA7F3D0)
    val Emerald50 = Color(0xFFECFDF5)
    val Amber900 = Color(0xFF78350F)
    val Amber800 = Color(0xFF92400E)
    val Amber700 = Color(0xFFB45309)
    val Amber200 = Color(0xFFFDE68A)
    val Amber50 = Color(0xFFFFFBEB)
    val Sky700 = Color(0xFF0369A1)
    val Sky50 = Color(0xFFF0F9FF)
    val Indigo700 = Color(0xFF4338CA)
}

private val LightColors = lightColorScheme(
    primary = GkColors.Teal700,
    onPrimary = GkColors.White,
    primaryContainer = GkColors.TealSoft,
    onPrimaryContainer = GkColors.Teal700,
    secondary = GkColors.Slate700,
    onSecondary = GkColors.White,
    background = GkColors.BgCanvas,
    onBackground = GkColors.Slate900,
    surface = GkColors.White,
    onSurface = GkColors.Slate900,
    surfaceVariant = GkColors.Slate50,
    onSurfaceVariant = GkColors.Slate600,
    outline = GkColors.Slate200,
    error = GkColors.Red700,
    onError = GkColors.White
)

private val AppTypography = Typography(
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        color = GkColors.Slate900
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        color = GkColors.Slate900
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        color = GkColors.Slate700
    ),
    bodySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = GkColors.Slate500
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp
    )
)

@Composable
fun GrihakoshTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightColors,
        typography = AppTypography,
        content = content
    )
}

@Composable
fun CardContainer(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 12.dp,
    contentPadding: Dp = 16.dp,
    containerColor: Color = GkColors.White,
    borderColor: Color = GkColors.Slate200,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(cornerRadius),
        color = containerColor,
        border = BorderStroke(1.dp, borderColor),
        shadowElevation = 0.dp
    ) {
        Column(modifier = Modifier.padding(contentPadding), content = content)
    }
}
