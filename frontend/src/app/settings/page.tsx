"use client";

import {useLanguage} from "@/components/providers/Language";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { isAxiosError } from "axios";
import { backendApi } from "@/services/api";
import { Workspace } from "@/components/ui/Workspace";
import PasswordField from "@/components/ui/PasswordField";

import { User, Lock, Bell, Save, LogOut } from "lucide-react";

type Profile = {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  district: string;
  isVerified: boolean;
  notificationPreferences?: {
    email: boolean;
  };
};

type Tab = "profile" | "security" | "notifications";

const tabs = [
  { id: "profile" as const, label: "User Profile", icon: User },
  { id: "security" as const, label: "Account Security", icon: Lock },
  { id: "notifications" as const, label: "Notifications", icon: Bell }
];

function errorMessage(error: unknown) {
  const message = isAxiosError(error) ? error.response?.data?.message : undefined;
  return typeof message === "string" ? message : undefined;
}

const buttonClass =
  "bg-primary text-primary-foreground px-6 py-3 rounded-2xl font-bold text-sm disabled:opacity-50 flex items-center gap-2";

export default function Settings() {
  const {t,text}=useLanguage();
  const router = useRouter();
  const [user, setUser] = useState<Profile | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("profile");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState("");
  const [emailAlerts, setEmailAlerts] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const { data } = await backendApi.get("/users/me");
        if (!active) return;

        const profile: Profile = data.data;

        setUser(profile);
        setName(profile.name);
        setPhone(profile.phone || "");
        setDistrict(profile.district || "");
        setEmailAlerts(
          profile.notificationPreferences?.email ?? true
        );
      } catch (err) {
        if (active) setError(errorMessage(err) || "");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadProfile();

    return () => {
      active = false;
    };
  }, []);

  function clearMessages() {
    setError("");
    setSuccess("");
  }

  function signOut() {
    router.replace("/login");
  }

  async function perform(
    action: () => Promise<void>,
    message?: string
  ) {
    clearMessages();
    setSaving(true);

    try {
      await action();
      if (message) setSuccess(message);
    } catch (err) {
      setError(errorMessage(err) || text("Request failed. Please try again.","கோரிக்கை தோல்வியடைந்தது. மீண்டும் முயலவும்."));
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();

    await perform(async () => {
      await backendApi.patch("/users/profile", {
        name,
        phone,
        district
      });
    }, text("Profile updated successfully.","பயனர் விவரங்கள் புதுப்பிக்கப்பட்டன."));
  }

  async function savePreferences(e: FormEvent) {
    e.preventDefault();

    await perform(async () => {
      await backendApi.patch("/users/preferences", {
        email: emailAlerts
      });
    }, text("Notification preferences saved.","அறிவிப்பு விருப்பங்கள் சேமிக்கப்பட்டன."));
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    clearMessages();

    if (newPassword !== confirmPassword) {
      setError(text("New passwords do not match.","புதிய கடவுச்சொற்கள் பொருந்தவில்லை."));
      return;
    }

    await perform(async () => {
      await backendApi.patch("/users/password", {
        currentPassword,
        newPassword
      });

      signOut();
    });
  }

  async function logoutAll() {
    if (!window.confirm(text("Sign out from all devices?","அனைத்து சாதனங்களிலிருந்தும் வெளியேற வேண்டுமா?"))) return;

    await perform(async () => {
      await backendApi.post("/users/logout-all");
      signOut();
    });
  }

  async function resendVerification() {
    await perform(async () => {
      try {
        const {status,data} = await backendApi.post("/users/resend-verification");
        if (status === 202) {
          setSuccess(text("Verification email queued for delivery.","சரிபார்ப்பு மின்னஞ்சல் அனுப்புவதற்காகக் காத்திருக்கிறது."));
        } else if (data.message === "Email already verified") {
          setUser(profile => profile && {...profile,isVerified:true});
          setSuccess(text("Email already verified.","மின்னஞ்சல் ஏற்கனவே சரிபார்க்கப்பட்டது."));
        } else {
          setSuccess(text("Verification email sent. Check your inbox.","சரிபார்ப்பு மின்னஞ்சல் அனுப்பப்பட்டது. உங்கள் அஞ்சல் பெட்டியைப் பார்க்கவும்."));
        }
      } catch (err) {
        if (!isAxiosError(err) || err.response?.status !== 503) throw err;
        setError(text("Email delivery is currently unavailable. Try again later.","மின்னஞ்சல் அனுப்பும் சேவை தற்போது கிடைக்கவில்லை. பின்னர் மீண்டும் முயலவும்."));
      }
    });
  }

  if (loading) {
    return (
      <div className="agri-panel p-8 space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("settings")}</h1>
        <p role="status" className="text-muted-foreground">
          {text("Loading account settings...","கணக்கு அமைப்புகள் ஏற்றப்படுகின்றன...")}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="agri-panel p-8 space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("settings")}</h1>
        <p role="alert">{error || text("Unable to load profile.","பயனர் விவரங்களை ஏற்ற முடியவில்லை.")}</p>
        <button className={buttonClass} onClick={signOut}>
          {text("Return to login","உள்நுழைவுக்குத் திரும்பவும்")}
        </button>
      </div>
    );
  }

  return (
    <Workspace title={t("settings")} description={text("Manage your AgriVision account and preferences.","உங்கள் AgriVision கணக்கையும் விருப்பங்களையும் நிர்வகிக்கவும்.")}>
      <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)] gap-5">
        <nav aria-label={text("Settings sections","அமைப்புப் பிரிவுகள்")} className="vision-settings-nav h-fit space-y-2">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              disabled={saving}
              aria-pressed={activeTab === id}
              aria-controls="settings-section"
              onClick={() => {
                setActiveTab(id);
                clearMessages();
              }}
              className={`w-full flex items-center gap-3 px-5 py-4 rounded-2xl font-bold text-sm transition-colors ${
                activeTab === id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <Icon size={18} />
              {text(label,label==="User Profile"?"பயனர் விவரங்கள்":label==="Account Security"?"கணக்குப் பாதுகாப்பு":label==="Notifications"?"அறிவிப்புகள்":label)}
            </button>
          ))}
        </nav>

        <section
          key={activeTab}
          id="settings-section"
          className="agri-panel min-w-0 p-6 md:p-8"
        >
          {error && (
            <p role="alert" className="mb-6 rounded-xl bg-red-500/10 text-red-600 p-4 text-sm">
              {error}
            </p>
          )}

          {success && (
            <p role="status" className="mb-6 rounded-xl bg-emerald-500/10 text-emerald-600 p-4 text-sm">
              {success}
            </p>
          )}

          {activeTab === "profile" && (
            <Panel title={text("User Profile","பயனர் விவரங்கள்")}>
              <form onSubmit={saveProfile} className="space-y-6">
                <Field label={text("Full Name","முழுப் பெயர்")} value={name}
                  onChange={setName} required />

                <Field label={text("Email Address","மின்னஞ்சல் முகவரி")} value={user.email}
                  disabled />

                <p className="text-xs text-muted-foreground">
                  {user.isVerified
                    ? text("Email verified","மின்னஞ்சல் சரிபார்க்கப்பட்டது")
                    : text("Email verification pending","மின்னஞ்சல் சரிபார்ப்பு நிலுவையில் உள்ளது")}
                </p>

                
                {!user.isVerified && (
                  <button
                    type="button"
                    disabled={saving}
                    className="text-sm font-semibold text-primary disabled:opacity-50"
                    onClick={resendVerification}
                  >
                    {text("Resend Verification Email","சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பவும்")}
                  </button>
                )}

                <Field label={text("Phone Number","தொலைபேசி எண்")} value={phone}
                  onChange={setPhone} type="tel" />

                <Field label={text("District","மாவட்டம்")} value={district}
                  onChange={setDistrict} required />

                <Field label={text("Account Type","கணக்கு வகை")} value={user.role}
                  disabled />

                <button disabled={saving} className={buttonClass}>
                  <Save size={16} />
                  {saving ? text("Saving...","சேமிக்கிறது...") : text("Save Profile","விவரங்களைச் சேமிக்கவும்")}
                </button>
              </form>
            </Panel>
          )}

          {activeTab === "security" && (
            <Panel title={text("Account Security","கணக்குப் பாதுகாப்பு")}>
              <form onSubmit={changePassword} aria-busy={saving} className="space-y-6">
                <PasswordField label={text("Current Password","தற்போதைய கடவுச்சொல்")}
                  name="currentPassword" value={currentPassword}
                  onChange={e=>setCurrentPassword(e.target.value)}
                  autoComplete="current-password" required />

                <PasswordField label={text("New Password","புதிய கடவுச்சொல்")}
                  name="newPassword" value={newPassword} aria-describedby="settings-password-help"
                  onChange={e=>setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={12} required />

                <PasswordField label={text("Confirm New Password","புதிய கடவுச்சொல்லை உறுதிப்படுத்தவும்")}
                  name="confirmPassword" value={confirmPassword}
                  onChange={e=>setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={12} required />

                <p id="settings-password-help" className="text-xs text-muted-foreground">
                  {text("Use at least 12 characters. Changing your password will revoke existing sessions.","குறைந்தது 12 எழுத்துகளைப் பயன்படுத்தவும். கடவுச்சொல்லை மாற்றினால் தற்போதைய அமர்வுகள் முடிவடையும்.")}
                </p>

                <button disabled={saving} className={buttonClass}>
                  {saving ? text("Updating...","புதுப்பிக்கிறது...") : text("Change Password","கடவுச்சொல்லை மாற்றவும்")}
                </button>
              </form>

              <div className="mt-10 pt-6 border-t border-border">
                <button
                  disabled={saving}
                  onClick={logoutAll}
                  className="flex items-center gap-2 text-red-600 font-bold text-sm disabled:opacity-50"
                >
                  <LogOut size={16} />
                  {text("Sign Out Everywhere","எல்லாச் சாதனங்களிலிருந்தும் வெளியேறவும்")}
                </button>
              </div>
            </Panel>
          )}

          {activeTab === "notifications" && (
            <Panel title={text("Notification Preferences","அறிவிப்பு விருப்பங்கள்")}>
              <form onSubmit={savePreferences} className="space-y-6">
                <label className="flex items-center justify-between gap-4 p-5 rounded-2xl bg-muted/40">
                  <span>
                    <span className="block font-bold">
                      {text("Email Notifications","மின்னஞ்சல் அறிவிப்புகள்")}
                    </span>
                    <span className="block text-xs text-muted-foreground mt-1">
                      {text("Receive updates after email verification and SMTP configuration.","மின்னஞ்சல் சரிபார்ப்பு மற்றும் SMTP அமைப்புக்குப் பின் புதுப்பிப்புகளைப் பெறலாம்.")}
                    </span>
                  </span>

                  <input
                    type="checkbox"
                    checked={emailAlerts}
                    onChange={e => setEmailAlerts(e.target.checked)}
                    className="w-5 h-5 accent-primary"
                  />
                </label>

                <p className="text-sm text-muted-foreground">
                  {text("In-app notifications remain available regardless of your email preference.","மின்னஞ்சல் விருப்பம் எதுவாக இருந்தாலும் செயலியின் அறிவிப்புகள் கிடைக்கும்.")}
                </p>

                <button disabled={saving} className={buttonClass}>
                  <Save size={16} />
                  {saving ? text("Saving...","சேமிக்கிறது...") : text("Save Preferences","விருப்பங்களைச் சேமிக்கவும்")}
                </button>
              </form>
            </Panel>
          )}
        </section>
      </div>
    </Workspace>
  );
}

function Panel({ title, children }: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <h2 className="text-2xl font-semibold mb-6">{title}</h2>
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  disabled = false,
  required = false,
  minLength,
  autoComplete
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  disabled?: boolean;
  required?: boolean;
  minLength?: number;
  autoComplete?: string;
}) {
  return (
    <label className="block space-y-2">
      <span className="text-xs font-bold text-muted-foreground">
        {label}
      </span>

      <input
        type={type}
        value={value}
        onChange={e => onChange?.(e.target.value)}
        disabled={disabled}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        className="w-full px-5 py-4 rounded-2xl bg-black/5 dark:bg-white/5 border border-border outline-none focus:ring-2 focus:ring-primary/30 text-sm disabled:opacity-50"
      />
    </label>
  );
}
