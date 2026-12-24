package be.popoche.app;

import android.app.Notification;

// Les notifications de la page (rappels Popoche) s'affichent au nom de l'appli.
public class DelegationService extends com.google.androidbrowserhelper.trusted.DelegationService {
    // Chrome ajoute l'adresse du site (« fou2ouf.github.io ») à côté du nom : on l'enlève, « Popoche » suffit.
    @Override
    public boolean onNotifyNotificationWithChannel(String platformTag, int platformId, Notification notification, String channelName) {
        if (notification.extras != null) notification.extras.remove(Notification.EXTRA_SUB_TEXT);
        return super.onNotifyNotificationWithChannel(platformTag, platformId, notification, channelName);
    }
}
