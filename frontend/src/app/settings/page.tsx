"use client";

import { useLanguage } from "@/components/providers/Language";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { isAxiosError } from "axios";
import { backendApi } from "@/services/api";
import { Workspace, actionClass, quietActionClass, fieldClass } from "@/components/ui/Workspace";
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
  { id: "notifications" as const, label: "Notifications", icon: Bell },
];

function errorMessage(error: unknown) {
  const message = isAxiosError(error) ? error.response?.data?.message : undefined;
  return typeof message === "string" ? message : undefined;
}

const buttonClass = actionClass;

export default function Settings() {
  const { t, text } = useLanguage();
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
        setEmailAlerts(profile.notificationPreferences?.email ?? true);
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

  async function perform(action: () => Promise<void>, message?: string) {
    clearMessages();
    setSaving(true);

    try {
      await action();
      if (message) setSuccess(message);
    } catch (err) {
      setError(
        errorMessage(err) ||
          text("Request failed. Please try again.", "கோரிக்கை தோல்வியடைந்தது. மீண்டும் முயலவும்."),
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(e: FormEvent) {
    e.preventDefault();

    await perform(
      async () => {
        await backendApi.patch("/users/profile", {
          name,
          phone,
          district,
        });
      },
      text("Profile updated successfully.", "பயனர் விவரங்கள் புதுப்பிக்கப்பட்டன."),
    );
  }

  async function savePreferences(e: FormEvent) {
    e.preventDefault();

    await perform(
      async () => {
        await backendApi.patch("/users/preferences", {
          email: emailAlerts,
        });
      },
      text("Notification preferences saved.", "அறிவிப்பு விருப்பங்கள் சேமிக்கப்பட்டன."),
    );
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    clearMessages();

    if (newPassword !== confirmPassword) {
      setError(text("New passwords do not match.", "புதிய கடவுச்சொற்கள் பொருந்தவில்லை."));
      return;
    }

    await perform(async () => {
      await backendApi.patch("/users/password", {
        currentPassword,
        newPassword,
      });

      signOut();
    });
  }

  async function logoutAll() {
    if (!window.confirm(text("Sign out from all devices?", "அனைத்து சாதனங்களிலிருந்தும் வெளியேற வேண்டுமா?")))
      return;

    await perform(async () => {
      await backendApi.post("/users/logout-all");
      signOut();
    });
  }

  async function resendVerification() {
    await perform(async () => {
      try {
        const { status, data } = await backendApi.post("/users/resend-verification");
        if (status === 202) {
          setSuccess(
            text("Verification email queued for delivery.", "சரிபார்ப்பு மின்னஞ்சல் அனுப்புவதற்காகக் காத்திருக்கிறது."),
          );
        } else if (data.message === "Email already verified") {
          setUser((profile) => profile && { ...profile, isVerified: true });
          setSuccess(text("Email already verified.", "மின்னஞ்சல் ஏற்கனவே சரிபார்க்கப்பட்டது."));
        } else {
          setSuccess(
            text(
              "Verification email sent. Check your inbox.",
              "சரிபார்ப்பு மின்னஞ்சல் அனுப்பப்பட்டது. உங்கள் அஞ்சல் பெட்டியைப் பார்க்கவும்.",
            ),
          );
        }
      } catch (err) {
        if (!isAxiosError(err) || err.response?.status !== 503) throw err;
        setError(
          text(
            "Email is switched off on this site, so no message was sent. Your account still works.",
            "இந்தத் தளத்தில் மின்னஞ்சல் சேவை நிறுத்தப்பட்டுள்ளது; செய்தி அனுப்பப்படவில்லை. உங்கள் கணக்கு வழக்கம்போல் இயங்கும்.",
          ),
        );
      }
    });
  }

  if (loading) {
    return (
      <div className="agri-panel p-8 space-y-2">
        <h1 className="vision-display">{t("settings")}</h1>
        <p role="status" className="text-muted-foreground">
          {text("Loading account settings...", "கணக்கு அமைப்புகள் ஏற்றப்படுகின்றன...")}
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="agri-panel p-8 space-y-2">
        <h1 className="vision-display">{t("settings")}</h1>
        <p role="alert">{error || text("Unable to load profile.", "பயனர் விவரங்களை ஏற்ற முடியவில்லை.")}</p>
        <button className={buttonClass} onClick={signOut}>
          {text("Return to login", "உள்நுழைவுக்குத் திரும்பவும்")}
        </button>
      </div>
    );
  }

  return (
    <Workspace
      title={t("settings")}
      description={text(
        "Manage your AgriVision account and preferences.",
        "உங்கள் AgriVision கணக்கையும் விருப்பங்களையும் நிர்வகிக்கவும்.",
      )}
    >
      <div className="vision-settings">
        <nav
          aria-label={text("Settings sections", "அமைப்புப் பிரிவுகள்")}
          className="vision-tabs vision-settings-nav h-fit"
        >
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
            >
              <Icon size={18} />
              {text(
                label,
                label === "User Profile"
                  ? "பயனர் விவரங்கள்"
                  : label === "Account Security"
                    ? "கணக்குப் பாதுகாப்பு"
                    : label === "Notifications"
                      ? "அறிவிப்புகள்"
                      : label,
              )}
            </button>
          ))}
        </nav>

        <section key={activeTab} id="settings-section" className="agri-panel min-w-0 p-5 md:p-7">
          {error && (
            <p
              role="alert"
              className="mb-6 rounded-lg border border-destructive/45 bg-destructive/8 px-4 py-3 text-destructive"
            >
              {error}
            </p>
          )}

          {success && (
            <p
              role="status"
              className="mb-6 rounded-lg border border-primary/45 bg-primary/8 px-4 py-3 text-primary"
            >
              {success}
            </p>
          )}

          {activeTab === "profile" && (
            <Panel title={text("User Profile", "பயனர் விவரங்கள்")}>
              <form onSubmit={saveProfile} className="space-y-6">
                <Field label={text("Full Name", "முழுப் பெயர்")} value={name} onChange={setName} required />

                <Field label={text("Email Address", "மின்னஞ்சல் முகவரி")} value={user.email} disabled />

                <p className="text-sm text-muted-foreground">
                  {user.isVerified
                    ? text("Email verified", "மின்னஞ்சல் சரிபார்க்கப்பட்டது")
                    : text("Email verification pending", "மின்னஞ்சல் சரிபார்ப்பு நிலுவையில் உள்ளது")}
                </p>

                {!user.isVerified && (
                  <button
                    type="button"
                    disabled={saving}
                    className="vision-text-action disabled:opacity-50"
                    onClick={resendVerification}
                  >
                    {text("Resend Verification Email", "சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பவும்")}
                  </button>
                )}

                <Field
                  label={text("Phone Number", "தொலைபேசி எண்")}
                  value={phone}
                  onChange={setPhone}
                  type="tel"
                />

                <Field label={text("District", "மாவட்டம்")} value={district} onChange={setDistrict} required />

                <Field label={text("Account Type", "கணக்கு வகை")} value={user.role} disabled />

                <button disabled={saving} className={buttonClass}>
                  <Save size={16} />
                  {saving ? text("Saving...", "சேமிக்கிறது...") : text("Save Profile", "விவரங்களைச் சேமிக்கவும்")}
                </button>
              </form>
            </Panel>
          )}

          {activeTab === "security" && (
            <Panel title={text("Account Security", "கணக்குப் பாதுகாப்பு")}>
              <form onSubmit={changePassword} aria-busy={saving} className="space-y-6">
                <PasswordField
                  label={text("Current Password", "தற்போதைய கடவுச்சொல்")}
                  name="currentPassword"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />

                <PasswordField
                  label={text("New Password", "புதிய கடவுச்சொல்")}
                  name="newPassword"
                  value={newPassword}
                  aria-describedby="settings-password-help"
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={12}
                  required
                />

                <PasswordField
                  label={text("Confirm New Password", "புதிய கடவுச்சொல்லை உறுதிப்படுத்தவும்")}
                  name="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  minLength={12}
                  required
                />

                <p id="settings-password-help" className="text-sm text-muted-foreground">
                  {text(
                    "Use at least 12 characters. Changing your password will revoke existing sessions.",
                    "குறைந்தது 12 எழுத்துகளைப் பயன்படுத்தவும். கடவுச்சொல்லை மாற்றினால் தற்போதைய அமர்வுகள் முடிவடையும்.",
                  )}
                </p>

                <button disabled={saving} className={buttonClass}>
                  {saving
                    ? text("Updating...", "புதுப்பிக்கிறது...")
                    : text("Change Password", "கடவுச்சொல்லை மாற்றவும்")}
                </button>
              </form>

              <div className="mt-8 pt-6 border-t border-border">
                <button
                  disabled={saving}
                  onClick={logoutAll}
                  className={quietActionClass + " text-destructive!"}
                >
                  <LogOut size={16} />
                  {text("Sign Out Everywhere", "எல்லாச் சாதனங்களிலிருந்தும் வெளியேறவும்")}
                </button>
              </div>
            </Panel>
          )}

          {activeTab === "notifications" && (
            <Panel title={text("Notification Preferences", "அறிவிப்பு விருப்பங்கள்")}>
              <form onSubmit={savePreferences} className="space-y-6">
                <label className="flex items-center justify-between gap-4 agri-insight">
                  <span>
                    <span className="block font-semibold">
                      {text("Email Notifications", "மின்னஞ்சல் அறிவிப்புகள்")}
                    </span>
                    <span className="block text-sm text-muted-foreground mt-1">
                      {text(
                        "Sent only if your email is verified and this site has email switched on.",
                        "மின்னஞ்சல் சரிபார்க்கப்பட்டு, இந்தத் தளத்தில் மின்னஞ்சல் சேவை இயங்கினால் மட்டுமே அனுப்பப்படும்.",
                      )}
                    </span>
                  </span>

                  <input
                    type="checkbox"
                    checked={emailAlerts}
                    onChange={(e) => setEmailAlerts(e.target.checked)}
                    className="w-5 h-5 accent-primary"
                  />
                </label>

                <p className="text-sm text-muted-foreground">
                  {text(
                    "In-app notifications remain available regardless of your email preference.",
                    "மின்னஞ்சல் விருப்பம் எதுவாக இருந்தாலும் செயலியின் அறிவிப்புகள் கிடைக்கும்.",
                  )}
                </p>

                <button disabled={saving} className={buttonClass}>
                  <Save size={16} />
                  {saving
                    ? text("Saving...", "சேமிக்கிறது...")
                    : text("Save Preferences", "விருப்பங்களைச் சேமிக்கவும்")}
                </button>
              </form>
            </Panel>
          )}
        </section>
      </div>
    </Workspace>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="vision-display mb-5">{title}</h2>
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
  autoComplete,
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
      <span className="font-medium">{label}</span>

      <input
        type={type}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        disabled={disabled}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        className={fieldClass}
      />
    </label>
  );
}
