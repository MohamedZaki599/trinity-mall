"use client";

import { useActionState, type ReactNode } from "react";
import { saveStaff, type StaffResult } from "@/app/admin/staff/actions";
import { roleNames } from "@/components/admin/crm-nav";
import { useLanguage } from "@/components/language-provider";
import type { StaffAccount } from "@/db/crm-staff";
import type { CrmRole } from "@/db/schema";

function StaffForm({ operation, id, submit, children }: {
  operation: string;
  id?: string;
  submit: string;
  children?: ReactNode;
}) {
  const { tr } = useLanguage();
  const [result, action, pending] = useActionState<StaffResult | null, FormData>(saveStaff, null);
  const messages: Record<StaffResult, string> = {
    ok: tr("تم الحفظ.", "Saved."),
    invalid: tr("تحقق من البيانات المدخلة.", "Check the submitted fields."),
    unavailable: tr("الحساب غير متاح أو البريد مستخدم بالفعل.", "Account unavailable or email already in use."),
    unauthorized: tr("يلزم تسجيل الدخول بحساب المالك.", "Sign in with an owner account."),
    last_owner: tr("يجب إبقاء مالك نظام نشط واحد على الأقل.", "At least one active owner is required."),
    server: tr("تعذّر الحفظ. حاول مرة أخرى.", "Unable to save. Try again."),
  };
  return (
    <form action={action} className={`lead-follow-up-editor${operation === "create" ? " crm-staff-create" : ""}`}
      onSubmit={(event) => {
        if (operation === "deactivate" && !window.confirm(tr("تعطيل هذا الحساب؟ لن يتمكن صاحبه من تسجيل الدخول.",
          "Deactivate this account? Its owner will no longer be able to sign in."))) event.preventDefault();
      }}>
      <input type="hidden" name="operation" value={operation} />
      {id && <input type="hidden" name="id" value={id} />}
      {children}
      <button type="submit" className="button button-outline" disabled={pending}>{submit}</button>
      {result && <p role={result === "ok" ? "status" : "alert"}>{messages[result]}</p>}
    </form>
  );
}

function RoleSelect({ initial }: { initial: CrmRole }) {
  const { tr } = useLanguage();
  return (
    <label>{tr("الدور", "Role")}
      <select name="role" defaultValue={initial}>
        {Object.entries(roleNames).map(([role, labels]) =>
          <option key={role} value={role}>{tr(...labels)}</option>)}
      </select>
    </label>
  );
}

function PasswordField() {
  const { tr } = useLanguage();
  return (
    <label>{tr("كلمة مرور جديدة (١٥ حرفًا على الأقل)", "New password (at least 15 characters)")}
      <input type="password" name="password" autoComplete="new-password" required minLength={15} maxLength={1024} />
    </label>
  );
}

export function StaffPanel({ accounts, allowed }: { accounts: StaffAccount[]; allowed: boolean }) {
  const { tr } = useLanguage();
  if (!allowed) {
    return <p role="alert">{tr("هذه الصفحة متاحة لمالك النظام فقط.", "This page is available to system owners only.")}</p>;
  }
  return (
    <>
      <h1>{tr("حسابات الفريق", "Staff accounts")}</h1>
      <StaffForm operation="create" submit={tr("إنشاء حساب", "Create account")}>
        <label>{tr("الاسم", "Name")}<input name="name" required maxLength={120} /></label>
        <label>{tr("البريد الإلكتروني", "Email")}<input name="email" type="email" required maxLength={254} /></label>
        <RoleSelect initial="representative" />
        <PasswordField />
      </StaffForm>
      <ul className="crm-staff-list">
        {accounts.map((account) => (
          <li key={account.id} className="crm-staff-card">
            <details>
              <summary>
                <bdi>{account.name}</bdi> · <bdi>{account.login}</bdi> · {tr(...roleNames[account.role])} ·{" "}
                <span className={`crm-staff-state${account.active ? " is-active" : " is-inactive"}`}>
                  {account.active ? tr("نشط", "Active") : tr("غير نشط", "Inactive")}
                </span>
              </summary>
              <StaffForm operation="role" id={account.id} submit={tr("حفظ الدور", "Save role")}>
                <RoleSelect initial={account.role} />
              </StaffForm>
              <StaffForm operation="password" id={account.id} submit={tr("استبدال كلمة المرور", "Replace password")}>
                <PasswordField />
              </StaffForm>
              <StaffForm operation={account.active ? "deactivate" : "reactivate"} id={account.id}
                submit={account.active ? tr("تعطيل الحساب", "Deactivate account") : tr("إعادة تنشيط الحساب", "Reactivate account")} />
              <StaffForm operation="revoke" id={account.id} submit={tr("إنهاء جلسات الحساب", "Revoke sessions")} />
            </details>
          </li>
        ))}
      </ul>
      {!accounts.length && <p className="crm-staff-empty">{tr("لا توجد حسابات فريق بعد. أنشئ الحساب الأول من النموذج أعلاه.",
        "No team accounts yet. Create the first account using the form above.")}</p>}
    </>
  );
}
