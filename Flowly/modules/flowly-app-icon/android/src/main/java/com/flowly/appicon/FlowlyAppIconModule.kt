package com.flowly.appicon

import android.content.ComponentName
import android.content.pm.PackageManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class FlowlyAppIconModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val defaultAlias: ComponentName
    get() = ComponentName(context.packageName, "${context.packageName}.MainActivityDefault")

  private val darkAlias: ComponentName
    get() = ComponentName(context.packageName, "${context.packageName}.MainActivityDark")

  override fun definition() = ModuleDefinition {
    Name("FlowlyAppIcon")

    Function("isSupported") {
      true
    }

    Function("getAppIconName") {
      val pm = context.packageManager
      val darkState = pm.getComponentEnabledSetting(darkAlias)
      if (darkState == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
        "AppIconDark"
      } else {
        null
      }
    }

    AsyncFunction("setAppIconName") { iconName: String? ->
      val pm = context.packageManager
      val useDark = iconName == "AppIconDark"

      pm.setComponentEnabledSetting(
        if (useDark) darkAlias else defaultAlias,
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP,
      )
      pm.setComponentEnabledSetting(
        if (useDark) defaultAlias else darkAlias,
        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
        PackageManager.DONT_KILL_APP,
      )

      if (useDark) "AppIconDark" else null
    }
  }
}

