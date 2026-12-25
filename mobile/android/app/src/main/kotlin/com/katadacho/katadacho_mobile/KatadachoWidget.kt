package com.katadacho.katadacho_mobile

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.SharedPreferences
import android.view.View
import android.widget.RemoteViews
import es.antonborri.home_widget.HomeWidgetLaunchIntent
import es.antonborri.home_widget.HomeWidgetProvider

/** Home screen widget: the PC, how busy it is, and the agents of T3 Code. The app writes the texts. */
class KatadachoWidget : HomeWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray, widgetData: SharedPreferences) {
        val agents = widgetData.getString("agents", "").orEmpty()
        for (id in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.katadacho_widget).apply {
                setTextViewText(R.id.widget_title, widgetData.getString("title", null) ?: "Katadacho")
                setTextViewText(R.id.widget_line, widgetData.getString("line", null) ?: "Open the app to connect")
                setTextViewText(R.id.widget_agents, agents)
                setViewVisibility(R.id.widget_agents, if (agents.isEmpty()) View.GONE else View.VISIBLE)
                setOnClickPendingIntent(R.id.widget_root, HomeWidgetLaunchIntent.getActivity(context, MainActivity::class.java))
            }
            appWidgetManager.updateAppWidget(id, views)
        }
    }
}
