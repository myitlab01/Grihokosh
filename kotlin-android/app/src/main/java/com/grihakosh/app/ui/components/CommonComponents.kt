package com.grihakosh.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.Smartphone
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.data.model.AccountTypeIconKey
import com.grihakosh.app.ui.theme.GkColors

fun accountTypeIconVector(iconKey: AccountTypeIconKey): ImageVector = when (iconKey) {
    AccountTypeIconKey.BANK -> Icons.Outlined.AccountBalance
    AccountTypeIconKey.MOBILE -> Icons.Outlined.Smartphone
    AccountTypeIconKey.CARD -> Icons.Outlined.CreditCard
    AccountTypeIconKey.WALLET -> Icons.Outlined.AccountBalanceWallet
    AccountTypeIconKey.CASH -> Icons.Outlined.Payments
}

@Composable
fun AccountTypeIconGlyph(
    iconKey: AccountTypeIconKey,
    tint: Color = GkColors.Teal700,
    size: Dp = 18.dp
) {
    Icon(
        imageVector = accountTypeIconVector(iconKey),
        contentDescription = null,
        tint = tint,
        modifier = Modifier.size(size)
    )
}

@Composable
fun GkTextField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    isNumeric: Boolean = false,
    textAlign: TextAlign = TextAlign.Start,
    maxLength: Int = 200,
    backgroundColor: Color = GkColors.White,
    padding: PaddingValues = PaddingValues(horizontal = 12.dp, vertical = 10.dp)
) {
    val bg = if (enabled) backgroundColor else GkColors.Slate100
    val textColor = if (enabled) GkColors.Slate900 else GkColors.Slate500
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(1.dp, GkColors.Slate300, RoundedCornerShape(8.dp))
            .padding(padding),
        contentAlignment = if (textAlign == TextAlign.End) Alignment.CenterEnd else Alignment.CenterStart
    ) {
        if (value.isEmpty()) {
            Text(
                text = placeholder,
                color = GkColors.Slate400,
                fontSize = 13.sp,
                fontFamily = if (isNumeric) FontFamily.Monospace else FontFamily.SansSerif,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = textAlign,
                modifier = Modifier.fillMaxWidth()
            )
        }
        BasicTextField(
            value = value,
            onValueChange = { raw ->
                val clipped = raw.take(maxLength)
                onValueChange(clipped)
            },
            enabled = enabled,
            singleLine = true,
            keyboardOptions = KeyboardOptions(
                keyboardType = if (isNumeric) KeyboardType.Decimal else KeyboardType.Text
            ),
            textStyle = TextStyle(
                color = textColor,
                fontSize = 14.sp,
                fontFamily = if (isNumeric) FontFamily.Monospace else FontFamily.SansSerif,
                fontWeight = if (isNumeric) FontWeight.Medium else FontWeight.Normal,
                textAlign = textAlign
            ),
            cursorBrush = SolidColor(GkColors.Teal700),
            modifier = Modifier.fillMaxWidth()
        )
    }
}

data class SelectOption<T>(
    val value: T,
    val label: String
)

@Composable
fun <T> GkSelectField(
    selectedValue: T,
    options: List<SelectOption<T>>,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    emptyLabel: String = "সাধারণ",
    compact: Boolean = false
) {
    var expanded by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.value == selectedValue }?.label ?: emptyLabel
    val bg = if (enabled) GkColors.White else GkColors.Slate100

    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(bg)
                .border(1.dp, GkColors.Slate300, RoundedCornerShape(8.dp))
                .clickable(enabled = enabled && options.isNotEmpty()) { expanded = true }
                .padding(horizontal = if (compact) 10.dp else 12.dp, vertical = if (compact) 8.dp else 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = selectedLabel,
                fontSize = if (compact) 12.sp else 14.sp,
                color = if (enabled) GkColors.Slate900 else GkColors.Slate500,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            Spacer(modifier = Modifier.width(4.dp))
            Icon(
                imageVector = Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = GkColors.Slate500,
                modifier = Modifier.size(18.dp)
            )
        }

        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            containerColor = GkColors.White
        ) {
            options.forEach { opt ->
                DropdownMenuItem(
                    text = {
                        Text(
                            text = opt.label,
                            fontSize = 13.sp,
                            fontWeight = if (opt.value == selectedValue) FontWeight.SemiBold else FontWeight.Normal,
                            color = if (opt.value == selectedValue) GkColors.Teal700 else GkColors.Slate800
                        )
                    },
                    onClick = {
                        expanded = false
                        onSelect(opt.value)
                    }
                )
            }
        }
    }
}

@Composable
fun GkPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    backgroundColor: Color = GkColors.Teal700,
    contentColor: Color = GkColors.White,
    leadingIcon: ImageVector? = null
) {
    Surface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(8.dp),
        color = if (enabled) backgroundColor else backgroundColor.copy(alpha = 0.6f),
        modifier = modifier
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            if (leadingIcon != null) {
                Icon(
                    imageVector = leadingIcon,
                    contentDescription = null,
                    tint = contentColor,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
            }
            Text(
                text = text,
                color = contentColor,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun GkSoftButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    backgroundColor: Color = GkColors.Slate100,
    contentColor: Color = GkColors.Slate700,
    borderColor: Color? = null,
    leadingIcon: ImageVector? = null
) {
    Surface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(8.dp),
        color = if (enabled) backgroundColor else backgroundColor.copy(alpha = 0.6f),
        border = borderColor?.let { BorderStroke(1.dp, it) },
        modifier = modifier
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center
        ) {
            if (leadingIcon != null) {
                Icon(
                    imageVector = leadingIcon,
                    contentDescription = null,
                    tint = contentColor,
                    modifier = Modifier.size(15.dp)
                )
                Spacer(modifier = Modifier.width(5.dp))
            }
            Text(
                text = text,
                color = contentColor,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
fun GkAlertBanner(
    text: String,
    isError: Boolean,
    modifier: Modifier = Modifier
) {
    val bg = if (isError) GkColors.Red50 else GkColors.Emerald50
    val border = if (isError) GkColors.Red200 else GkColors.Emerald200
    val textColor = if (isError) GkColors.Red700 else GkColors.Emerald700
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(bg)
            .border(1.dp, border, RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp)
    ) {
        Text(
            text = text,
            color = textColor,
            fontSize = 12.sp,
            lineHeight = 17.sp
        )
    }
}

@Composable
fun GkProgressBar(
    fraction: Float,
    fillColor: Color,
    modifier: Modifier = Modifier,
    height: Dp = 8.dp
) {
    val clamped = fraction.coerceIn(0f, 1f)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(RoundedCornerShape(999.dp))
            .background(GkColors.Slate100)
    ) {
        if (clamped > 0f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(clamped)
                    .height(height)
                    .clip(RoundedCornerShape(999.dp))
                    .background(fillColor)
            )
        }
    }
}
