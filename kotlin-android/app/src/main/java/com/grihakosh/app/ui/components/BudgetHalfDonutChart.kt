package com.grihakosh.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.grihakosh.app.data.util.CategoryTreeNode
import com.grihakosh.app.data.util.Formatters
import com.grihakosh.app.ui.theme.CardContainer
import com.grihakosh.app.ui.theme.GkColors
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private data class ArcSegment(
    val key: String,
    val label: String,
    val color: Color,
    val amount: Double,
    val limit: Double,
    val startAngle: Float,
    val endAngle: Float,
    val isRemaining: Boolean = false
)

@Composable
fun BudgetHalfDonutChart(
    totalBudget: Double,
    totalSpent: Double,
    tree: List<CategoryTreeNode>,
    currency: String,
    onManageBudget: () -> Unit,
    onSelectCategory: (String) -> Unit
) {
    var selectedKey by remember(tree, totalBudget, totalSpent) { mutableStateOf<String?>(null) }

    val denominator = max(max(totalBudget, totalSpent), 1.0)
    val usedPct = when {
        totalBudget > 0 -> ((totalSpent / totalBudget) * 100.0).roundToInt()
        totalSpent > 0 -> 100
        else -> 0
    }
    val remaining = totalBudget - totalSpent
    val isOver = if (totalBudget > 0) totalSpent > totalBudget else totalSpent > 0
    val isWarning = !isOver && totalBudget > 0 && totalSpent >= totalBudget * 0.8

    val segments = remember(tree, denominator, totalBudget, totalSpent, isOver) {
        val activeCats = tree.filter { it.spent > 0 }.sortedByDescending { it.spent }
        val list = mutableListOf<ArcSegment>()
        var currentAngle = 0f

        for (cat in activeCats) {
            val span = ((cat.spent / denominator) * 180.0).toFloat()
            if (span <= 0f) continue
            val nextAngle = min(180f, currentAngle + span)
            val budgetCutoff = ((totalBudget / denominator) * 180.0).toFloat()
            val segColor = if (isOver && nextAngle > budgetCutoff) GkColors.Red600 else cat.color
            list.add(
                ArcSegment(
                    key = cat.key,
                    label = cat.label,
                    color = segColor,
                    amount = cat.spent,
                    limit = cat.limit,
                    startAngle = currentAngle,
                    endAngle = nextAngle
                )
            )
            currentAngle = nextAngle
        }

        if (totalBudget > totalSpent && currentAngle < 180f) {
            list.add(
                ArcSegment(
                    key = "remaining",
                    label = "অবশিষ্ট বাজেট",
                    color = GkColors.Slate200,
                    amount = totalBudget - totalSpent,
                    limit = totalBudget,
                    startAngle = currentAngle,
                    endAngle = 180f,
                    isRemaining = true
                )
            )
        }
        list
    }

    val activeSeg = segments.firstOrNull { it.key == selectedKey }

    CardContainer(
        modifier = Modifier.fillMaxWidth(),
        cornerRadius = 12.dp,
        contentPadding = 20.dp
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "প্রোগ্রেস",
                fontSize = 17.sp,
                fontWeight = FontWeight.Bold,
                color = GkColors.Slate900
            )
            Text(
                text = "বাজেট সমন্বয় করুন",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = GkColors.Teal700,
                modifier = Modifier
                    .clickable { onManageBudget() }
                    .padding(vertical = 4.dp, horizontal = 2.dp)
            )
        }

        Spacer(modifier = Modifier.height(16.dp))

        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .widthIn(max = 350.dp)
                    .fillMaxWidth()
                    .height(195.dp),
                contentAlignment = Alignment.BottomCenter
            ) {
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(segments) {
                            detectTapGestures { offset ->
                                val w = size.width.toFloat()
                                val h = size.height.toFloat()
                                val strokePx = 30.dp.toPx()
                                val radius = min(w / 2f - strokePx * 0.65f, h - strokePx * 0.6f)
                                val cx = w / 2f
                                val cy = h - 18.dp.toPx()
                                val dx = offset.x - cx
                                val dy = offset.y - cy
                                val dist = hypot(dx, dy)
                                if (dy <= strokePx / 2f &&
                                    dist >= radius - strokePx * 0.8f &&
                                    dist <= radius + strokePx * 0.8f
                                ) {
                                    // Map angle in top semi-circle: left (-x) = 0, top (-y) = 90, right (+x) = 180
                                    val rad = atan2(-dy, -dx)
                                    val deg = Math.toDegrees(rad.toDouble()).toFloat().coerceIn(0f, 180f)
                                    val hit = segments.firstOrNull { deg >= it.startAngle && deg <= it.endAngle }
                                    if (hit != null) {
                                        if (selectedKey == hit.key && !hit.isRemaining) {
                                            onSelectCategory(hit.key)
                                        } else {
                                            selectedKey = if (selectedKey == hit.key) null else hit.key
                                        }
                                    } else {
                                        selectedKey = null
                                    }
                                } else {
                                    selectedKey = null
                                }
                            }
                        }
                ) {
                    val strokePx = 30.dp.toPx()
                    val radius = min(size.width / 2f - strokePx * 0.65f, size.height - strokePx * 0.6f)
                    val cx = size.width / 2f
                    val cy = size.height - 18.dp.toPx()
                    val topLeft = Offset(cx - radius, cy - radius)
                    val arcSize = Size(radius * 2f, radius * 2f)

                    // Track background
                    drawArc(
                        color = GkColors.Slate100,
                        startAngle = 180f,
                        sweepAngle = 180f,
                        useCenter = false,
                        topLeft = topLeft,
                        size = arcSize,
                        style = Stroke(width = strokePx, cap = StrokeCap.Butt)
                    )

                    // Colored segments
                    for (seg in segments) {
                        val isSelected = selectedKey == seg.key
                        val sweep = max(0.5f, seg.endAngle - seg.startAngle)
                        val alpha = if (selectedKey != null && !isSelected) 0.45f else 1f
                        drawArc(
                            color = seg.color.copy(alpha = alpha),
                            startAngle = 180f + seg.startAngle,
                            sweepAngle = sweep,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(
                                width = if (isSelected) strokePx + 5.dp.toPx() else strokePx,
                                cap = StrokeCap.Butt
                            )
                        )
                    }
                }

                // Center Metric Readout matching SVG text positions
                Column(
                    modifier = Modifier
                        .fillMaxWidth(0.68f)
                        .padding(bottom = 22.dp)
                        .clickable {
                            if (activeSeg != null && !activeSeg.isRemaining) {
                                onSelectCategory(activeSeg.key)
                            } else if (totalBudget == 0.0) {
                                onManageBudget()
                            }
                        },
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    val statusLabel = when {
                        activeSeg != null -> activeSeg.label
                        totalBudget == 0.0 -> "বাজেট সেট করা নেই"
                        isOver -> "বাজেট অতিক্রম (${Formatters.toBnDigits(usedPct)}%)"
                        isWarning -> "সতর্কতা (${Formatters.toBnDigits(usedPct)}% ব্যবহৃত)"
                        else -> "স্বাভাবিক (${Formatters.toBnDigits(usedPct)}% ব্যবহৃত)"
                    }
                    val statusColor = when {
                        activeSeg != null -> GkColors.Slate600
                        isOver -> GkColors.Red600
                        isWarning -> GkColors.Amber700
                        else -> GkColors.Teal700
                    }
                    Text(
                        text = statusLabel,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = statusColor,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = Formatters.formatMoney(activeSeg?.amount ?: totalSpent, currency),
                        fontSize = 23.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = GkColors.Slate900,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    val captionText = when {
                        activeSeg != null -> when {
                            activeSeg.isRemaining -> "মোট বাজেট ${Formatters.formatMoney(totalBudget, currency)}"
                            activeSeg.limit > 0 -> "খাত বাজেট ${Formatters.formatMoney(activeSeg.limit, currency)}"
                            else -> {
                                val share = if (totalSpent > 0) ((activeSeg.amount / totalSpent) * 100.0).roundToInt() else 0
                                "মোট খরচের ${Formatters.toBnDigits(share)}%"
                            }
                        }
                        totalBudget > 0 -> "মোট বাজেট ${Formatters.formatMoney(totalBudget, currency)}"
                        else -> "বাজেট তৈরি করতে ক্লিক করুন"
                    }
                    Text(
                        text = captionText,
                        fontSize = 11.5.sp,
                        color = GkColors.Slate500,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            HorizontalDivider(color = GkColors.Slate100, modifier = Modifier.widthIn(max = 350.dp))
            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier
                    .widthIn(max = 350.dp)
                    .fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(text = "খরচ: ", fontSize = 12.sp, color = GkColors.Slate600)
                    Text(
                        text = Formatters.formatMoney(totalSpent, currency),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = GkColors.Slate900
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = if (remaining >= 0) "অবশিষ্ট: " else "অতিরিক্ত: ",
                        fontSize = 12.sp,
                        color = GkColors.Slate600
                    )
                    Text(
                        text = Formatters.formatMoney(abs(remaining), currency),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = if (remaining < 0) GkColors.Red700 else GkColors.Emerald700
                    )
                }
            }
        }
    }
}
