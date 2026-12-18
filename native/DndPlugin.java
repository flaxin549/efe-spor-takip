package com.efe.sportakip;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DndPlugin")
public class DndPlugin extends Plugin {
  @PluginMethod
  public void setDnd(PluginCall call) {
    Boolean enable = call.getBoolean("enable", true);
    NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
    if (!nm.isNotificationPolicyAccessGranted()) {
      Intent intent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(intent);
      JSObject r = new JSObject(); r.put("ok", false); r.put("reason", "DND iznini aç");
      call.resolve(r); return;
    }
    nm.setInterruptionFilter(enable ? NotificationManager.INTERRUPTION_FILTER_PRIORITY : NotificationManager.INTERRUPTION_FILTER_ALL);
    JSObject r = new JSObject(); r.put("ok", true);
    call.resolve(r);
  }
}
