package com.buff.navigation

import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.MonitorWeight
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.TrackChanges
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nativephp.mobile.ui.nativerender.NativeTabPresentationContext
import com.nativephp.mobile.ui.nativerender.NativeTabPresentationRegistry
import com.nativephp.mobile.ui.nativerender.NativeTabRole

@Suppress("UNUSED_PARAMETER")
fun registerBuffNavigation(context: Context) {
    NativeTabPresentationRegistry.register("buff:floating") { navigation ->
        BuffNavigation(navigation)
    }
}

@Composable
private fun BuffNavigation(navigation: NativeTabPresentationContext) {
    if (navigation.isHidden) return
    val destinations = navigation.tabs.filter { it.role == NativeTabRole.NAVIGATION }
    val add = navigation.tabs.firstOrNull { it.role == NativeTabRole.ACTION }
    Row(
        modifier = Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Surface(
            modifier = Modifier.weight(1f),
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surface,
            shadowElevation = 2.dp,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(4.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                destinations.forEach { tab ->
                    val selected = tab.id == navigation.selectedTabIdentifier
                    Surface(
                        modifier = Modifier.widthIn(min = 44.dp),
                        shape = CircleShape,
                        contentColor = if (selected) MaterialTheme.colorScheme.onPrimary
                            else MaterialTheme.colorScheme.onSurface,
                        color = if (selected) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.surface,
                    ) {
                        Row(
                            modifier = Modifier.height(44.dp)
                                .selectable(selected, role = Role.Tab) { navigation.activate(tab.id) }
                                .padding(horizontal = 2.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            val icon = when (tab.id.substringBefore('#')) {
                                "goals" -> Icons.Rounded.TrackChanges
                                "progress" -> Icons.Rounded.MonitorWeight
                                "settings" -> Icons.Rounded.Settings
                                else -> Icons.Rounded.Home
                            }
                            Icon(
                                icon,
                                contentDescription = if (selected) null else tab.accessibilityLabel,
                                modifier = Modifier.size(20.dp),
                            )
                            AnimatedVisibility(
                                visible = selected,
                                enter = fadeIn(tween(150, easing = CubicBezierEasing(0.23f, 1f, 0.32f, 1f))),
                                exit = ExitTransition.None,
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        tab.label,
                                        style = MaterialTheme.typography.labelMedium,
                                        fontSize = 12.sp,
                                        letterSpacing = 0.sp,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        if (add != null) {
            Surface(
                onClick = { navigation.activate(add.id) },
                modifier = Modifier.size(52.dp),
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
                shadowElevation = 2.dp,
            ) {
                Row(horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Add, contentDescription = add.accessibilityLabel, modifier = Modifier.size(24.dp))
                }
            }
        }
    }
}
