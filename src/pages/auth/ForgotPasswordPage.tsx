import { useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/api";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import type { ApiEnvelope } from "../../types/saas";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"request" | "reset">("request");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiClient.post<ApiEnvelope<{ devResetToken?: string } | null>>(
        "/auth/forgot-password",
        { email }
      );
      toast.success(res.data.message || "Reset request submitted");
      if (res.data.data?.devResetToken) {
        setToken(res.data.data.devResetToken);
        toast.info("Dev mode: reset token pre-filled below.");
      }
      setStep("reset");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to request reset");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiClient.post("/auth/reset-password", { token, password });
      toast.success("Password reset successfully! Please sign in.");
      setStep("request");
      setToken("");
      setPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Password reset failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--brand-bg)]">
      <div className="w-full max-w-md">
        <Card>
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold">
                {step === "request" ? "Forgot Password" : "Reset Password"}
              </h1>
              <p className="text-xs text-[var(--brand-muted)]">
                {step === "request"
                  ? "Request a secure reset token"
                  : "Enter your token and new password"}
              </p>
            </div>
          </div>

          {step === "request" ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <Input
                id="reset-email"
                type="email"
                label="Account Email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gym.com"
              />
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Send Reset Token
              </Button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <Input
                id="reset-token"
                label="Reset Token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste reset token"
              />
              <Input
                id="new-password"
                type="password"
                label="New Password (min 8 chars)"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Reset Password
              </Button>
            </form>
          )}

          <div className="mt-5 text-center text-sm">
            <Link to="/login" className="text-[var(--brand-primary)] hover:underline">
              ← Back to Sign In
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
