package com.ahmed.pocketai;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import java.io.ByteArrayOutputStream;

/**
 * Built-in MediaProjection one-frame screen capture service for Pocket AI.
 * Captures a single JPEG frame on demand when the user taps "Keep frame" in the notification,
 * then hands it directly to MainActivity / WebUI.
 */
public class ScreenCaptureService extends Service {
    public static volatile byte[] capturedFrame = null;
    public static volatile boolean active = false;
    public static volatile String statusText = "Not sharing.";

    public static final String ACTION_SAMPLE = "com.ahmed.pocketai.SCREEN_SAMPLE";
    public static final String ACTION_STOP = "com.ahmed.pocketai.SCREEN_STOP";
    public static final String ACTION_FRAME_READY = "com.ahmed.pocketai.SCREEN_FRAME_READY";

    private static final String CHANNEL_ID = "pocketai-screen";
    private static final int NOTIF_ID = 4072;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private MediaProjection projection;
    private VirtualDisplay virtualDisplay;
    private ImageReader reader;
    private Image latestImage;
    private boolean closing = false;
    private int width = 480;
    private int height = 800;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private PendingIntent serviceAction(String action) {
        Intent i = new Intent(this, ScreenCaptureService.class).setAction(action);
        return PendingIntent.getService(this, action.hashCode(), i,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification buildNotification(String text) {
        PendingIntent openApp = PendingIntent.getActivity(this, 10,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notif_ai)
                .setContentTitle("Pocket AI screen capture")
                .setContentText(text)
                .setContentIntent(openApp)
                .addAction(0, "Keep frame", serviceAction(ACTION_SAMPLE))
                .addAction(0, "Stop", serviceAction(ACTION_STOP))
                .setOngoing(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_SAMPLE.equals(action)) {
            if (active) sampleFrame();
            else stopSelf();
            return START_NOT_STICKY;
        }
        if (projection != null) return START_NOT_STICKY;

        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(new NotificationChannel(
                        CHANNEL_ID, "Pocket AI screen capture", NotificationManager.IMPORTANCE_LOW));
            }
            startForeground(NOTIF_ID,
                    buildNotification("Switch to any app, then tap Keep frame."),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);

            Intent consent = intent.getParcelableExtra("token");
            MediaProjectionManager mpm = getSystemService(MediaProjectionManager.class);
            projection = mpm != null ? mpm.getMediaProjection(Activity.RESULT_OK, consent) : null;
            if (projection == null) throw new IllegalStateException("Screen consent expired");

            capturedFrame = null;
            computeSize(intent.getIntExtra("w", 480), intent.getIntExtra("h", 800));
            reader = createReader();

            projection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    stopSelf();
                }

                @Override
                public void onCapturedContentResize(int x, int y) {
                    if (virtualDisplay == null || closing || x <= 0 || y <= 0) return;
                    int oldW = width, oldH = height;
                    computeSize(x, y);
                    if (width == oldW && height == oldH) return;
                    ImageReader next = createReader();
                    virtualDisplay.resize(width, height, getResources().getConfiguration().densityDpi);
                    virtualDisplay.setSurface(next.getSurface());
                    ImageReader old = reader;
                    if (latestImage != null) {
                        latestImage.close();
                        latestImage = null;
                    }
                    reader = next;
                    old.close();
                }
            }, handler);

            virtualDisplay = projection.createVirtualDisplay(
                    "PocketAI-Frame", width, height,
                    getResources().getConfiguration().densityDpi,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    reader.getSurface(), null, handler);
            active = true;
            statusText = "Sharing active. Switch apps and tap Keep frame in the notification.";
            handler.postDelayed(this::stopSelf, 300_000L);
        } catch (Exception e) {
            statusText = "Screen capture failed: " + e.getMessage();
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private void computeSize(int x, int y) {
        double scale = Math.min(1.0, 800.0 / Math.max(1, Math.max(x, y)));
        width = Math.max(2, (int) (x * scale));
        height = Math.max(2, (int) (y * scale));
    }

    private ImageReader createReader() {
        ImageReader r = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3);
        r.setOnImageAvailableListener(ir -> {
            if (ir != reader || closing) return;
            try {
                Image next = ir.acquireLatestImage();
                if (next != null) {
                    if (latestImage != null) latestImage.close();
                    latestImage = next;
                }
            } catch (IllegalStateException ignored) {}
        }, handler);
        return r;
    }

    private void sampleFrame() {
        try {
            Image img = latestImage;
            if (img == null) {
                statusText = "No frame ready yet. Tap Keep frame again.";
                return;
            }
            Image.Plane plane = img.getPlanes()[0];
            int iw = img.getWidth();
            int ih = img.getHeight();
            int stride = plane.getRowStride() / plane.getPixelStride();
            Bitmap padded = Bitmap.createBitmap(stride, ih, Bitmap.Config.ARGB_8888);
            padded.copyPixelsFromBuffer(plane.getBuffer());
            Bitmap crop = Bitmap.createBitmap(padded, 0, 0, iw, ih);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            crop.compress(Bitmap.CompressFormat.JPEG, 82, out);
            capturedFrame = out.toByteArray();
            crop.recycle();
            if (crop != padded) padded.recycle();
            statusText = "Frame captured! Returning to Pocket AI.";

            Intent reopen = new Intent(this, MainActivity.class)
                    .setAction(ACTION_FRAME_READY)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(reopen);
            stopSelf();
        } catch (Exception e) {
            statusText = "Capture error: " + e.getMessage();
        }
    }

    @Override
    public void onDestroy() {
        closing = true;
        active = false;
        handler.removeCallbacksAndMessages(null);
        if (virtualDisplay != null) { try { virtualDisplay.release(); } catch (Exception ignored) {} virtualDisplay = null; }
        if (latestImage != null) { try { latestImage.close(); } catch (Exception ignored) {} latestImage = null; }
        if (reader != null) { try { reader.close(); } catch (Exception ignored) {} reader = null; }
        if (projection != null) { try { projection.stop(); } catch (Exception ignored) {} projection = null; }
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
