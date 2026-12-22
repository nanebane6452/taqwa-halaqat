package com.taqwa.halaqat;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntent;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import java.util.Arrays;
import java.util.List;

public class MainActivity extends Activity {
    private static final String DEFAULT_URL = "https://nanebane6452.github.io/taqwa-halaqat/";
    private static final String EXPECTED_HOST = "nanebane6452.github.io";
    private static final String EXPECTED_PATH_PREFIX = "/taqwa-halaqat";
    private static final String KEY_LAUNCHED = "twa_launched";

    private static final int BRAND_COLOR = 0xFF065F46;
    private static final int NAV_COLOR = 0xFFFFFFFF;

    private static final List<String> CHROME_PACKAGES = Arrays.asList(
            "com.android.chrome",
            "com.chrome.beta",
            "com.chrome.dev"
    );

    private static final List<String> FALLBACK_PACKAGES = Arrays.asList(
            "com.sec.android.app.sbrowser",
            "com.microsoft.emmx",
            "com.brave.browser",
            "com.opera.browser",
            "org.mozilla.firefox"
    );

    private CustomTabsServiceConnection mConnection;
    private boolean mBound = false;
    private boolean mLaunched = false;
    private Uri mLaunchUri;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        mLaunchUri = resolveLaunchUri(getIntent());

        if (savedInstanceState != null && savedInstanceState.getBoolean(KEY_LAUNCHED, false)) {
            mLaunched = true;
            return;
        }

        launchApp();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        mLaunchUri = resolveLaunchUri(intent);
        mLaunched = false;
        launchApp();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean(KEY_LAUNCHED, mLaunched);
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        if (mLaunched) {
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        if (mBound && mConnection != null) {
            try {
                unbindService(mConnection);
            } catch (IllegalArgumentException ignored) {
                // Service was already unbound by the system.
            }
            mBound = false;
        }
        mConnection = null;
        super.onDestroy();
    }

    private Uri resolveLaunchUri(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null
                    && "https".equalsIgnoreCase(data.getScheme())
                    && EXPECTED_HOST.equalsIgnoreCase(data.getHost())) {
                String path = data.getPath();
                if (path != null && (path.equals(EXPECTED_PATH_PREFIX) || path.startsWith(EXPECTED_PATH_PREFIX + "/"))) {
                    return data;
                }
            }
        }
        return Uri.parse(DEFAULT_URL);
    }

    private String pickBrowserPackage() {
        String chromePkg = CustomTabsClient.getPackageName(this, CHROME_PACKAGES, true);
        if (chromePkg != null) {
            return chromePkg;
        }
        String preferredFallback = CustomTabsClient.getPackageName(this, FALLBACK_PACKAGES, false);
        if (preferredFallback != null) {
            return preferredFallback;
        }
        return CustomTabsClient.getPackageName(this, null);
    }

    private void launchApp() {
        final String providerPackage = pickBrowserPackage();
        if (providerPackage == null) {
            launchExternalBrowser();
            return;
        }

        mConnection = new CustomTabsServiceConnection() {
            @Override
            public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
                if (mLaunched || isFinishing()) {
                    return;
                }
                try {
                    client.warmup(0L);
                    CustomTabsSession session = client.newSession(null);
                    CustomTabColorSchemeParams colorParams = new CustomTabColorSchemeParams.Builder()
                            .setToolbarColor(BRAND_COLOR)
                            .setSecondaryToolbarColor(BRAND_COLOR)
                            .setNavigationBarColor(NAV_COLOR)
                            .build();

                    if (session != null) {
                        TrustedWebActivityIntent twaIntent = new TrustedWebActivityIntentBuilder(mLaunchUri)
                                .setDefaultColorSchemeParams(colorParams)
                                .build(session);
                        twaIntent.getIntent().setPackage(providerPackage);
                        mLaunched = true;
                        twaIntent.launchTrustedWebActivity(MainActivity.this);
                        return;
                    }
                } catch (Throwable ignored) {
                    // Fall through to Custom Tab / browser fallback.
                }
                launchCustomTabFallback(providerPackage);
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                mBound = false;
            }
        };

        try {
            mBound = CustomTabsClient.bindCustomTabsService(this, providerPackage, mConnection);
        } catch (Throwable ignored) {
            mBound = false;
        }

        if (!mBound) {
            launchCustomTabFallback(providerPackage);
        }
    }

    private void launchCustomTabFallback(String providerPackage) {
        if (mLaunched || isFinishing()) {
            return;
        }
        try {
            CustomTabColorSchemeParams colorParams = new CustomTabColorSchemeParams.Builder()
                    .setToolbarColor(BRAND_COLOR)
                    .setSecondaryToolbarColor(BRAND_COLOR)
                    .setNavigationBarColor(NAV_COLOR)
                    .build();
            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder()
                    .setDefaultColorSchemeParams(colorParams)
                    .build();
            if (providerPackage != null) {
                customTabsIntent.intent.setPackage(providerPackage);
            }
            mLaunched = true;
            customTabsIntent.launchUrl(this, mLaunchUri);
        } catch (Throwable ignored) {
            launchExternalBrowser();
        }
    }

    private void launchExternalBrowser() {
        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW, mLaunchUri);
            viewIntent.addCategory(Intent.CATEGORY_BROWSABLE);
            mLaunched = true;
            startActivity(viewIntent);
            finish();
        } catch (ActivityNotFoundException ex) {
            mLaunched = false;
            showNoBrowserScreen();
        }
    }

    private void showNoBrowserScreen() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(BRAND_COLOR);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("تطبيق حلقات التقوى");
        title.setTextColor(Color.WHITE);
        title.setTextSize(22);
        title.setGravity(Gravity.CENTER);

        TextView msg = new TextView(this);
        msg.setText("يرجى تثبيت متصفح Google Chrome لتشغيل التطبيق وتسجيل الدخول بحساب جوجل.");
        msg.setTextColor(0xFFFEF3C7);
        msg.setTextSize(16);
        msg.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams msgParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        msgParams.topMargin = (int) (14 * getResources().getDisplayMetrics().density);
        msg.setLayoutParams(msgParams);

        Button retryBtn = new Button(this);
        retryBtn.setText("إعادة المحاولة");
        LinearLayout.LayoutParams btnParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        btnParams.topMargin = (int) (20 * getResources().getDisplayMetrics().density);
        retryBtn.setLayoutParams(btnParams);
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                launchApp();
            }
        });

        layout.addView(title);
        layout.addView(msg);
        layout.addView(retryBtn);
        setContentView(layout);
    }
}
