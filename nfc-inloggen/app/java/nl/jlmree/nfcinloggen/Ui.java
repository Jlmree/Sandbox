package nl.jlmree.nfcinloggen;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Gedeelde vormgeving. */
final class Ui {
    static final int NACHT = 0xFF12211F, VLAK = 0xFF1D312E, LICHT = 0xFFEAF1EF, ZACHT = 0xFFA9BDB9,
            GEEL = 0xFFF2B84B, GROEN = 0xFF1F7A4D, ROOD = 0xFF9C3B2E;

    static int dp(Context c, int v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    static TextView tekst(Context c, String t, int sp, int kleur, boolean vet) {
        TextView v = new TextView(c);
        v.setText(t);
        v.setTextColor(kleur);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        v.setLineSpacing(0, 1.15f);
        if (vet) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    static GradientDrawable vlak(Context c, int kleur, int straal) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(kleur);
        d.setCornerRadius(dp(c, straal));
        return d;
    }

    static Button knop(Context c, String t, boolean hoofd, View.OnClickListener l) {
        Button b = new Button(c);
        b.setText(t);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        b.setTextColor(hoofd ? NACHT : LICHT);
        b.setStateListAnimator(null);
        b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x40FFFFFF), vlak(c, hoofd ? GEEL : 0xFF2C4642, 12), null));
        b.setMinHeight(dp(c, 52));
        b.setOnClickListener(l);
        return b;
    }

    static LinearLayout kolom(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    static void zet(LinearLayout ouder, View v, int boven) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(ouder.getContext(), boven);
        ouder.addView(v, p);
    }

    static LinearLayout kaart(Context c, String titel) {
        LinearLayout k = kolom(c);
        int r = dp(c, 18);
        k.setPadding(r, r, r, r);
        k.setBackground(vlak(c, VLAK, 16));
        zet(k, tekst(c, titel, 18, LICHT, true), 0);
        return k;
    }

    @SuppressWarnings("deprecation")
    static void tril(Context c, long... patroon) {
        Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
        if (v != null) v.vibrate(patroon, -1);
    }

    static final int MIDDEN = Gravity.CENTER;
    private Ui() { }
}
