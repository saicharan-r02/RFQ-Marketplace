import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage, fieldErrors } from '../api/api';
import AuthLayout from '../components/AuthLayout';

const ROLES = [
    { value: 'BUYER', title: 'Buyer', text: 'Post requests for quotation and compare supplier bids.' },
    { value: 'SUPPLIER', title: 'Supplier', text: 'Browse open requests and send quotations.' },
];

function Field({ id, label, error, hint, children }) {
    return (
        <div>
            <label htmlFor={id} className="label">{label}</label>
            {children}
            {hint && !error && <p className="hint">{hint}</p>}
            {error && <p id={`${id}-error`} className="field-error">{error}</p>}
        </div>
    );
}

export default function Register() {
    const [form, setForm] = useState({ role: 'BUYER', name: '', companyName: '', email: '', password: '', phone: '' });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const { register } = useAuth();
    const navigate = useNavigate();

    const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
    const inputProps = (key, id = key) => ({
        id,
        value: form[key],
        onChange: set(key),
        className: 'input',
        'aria-invalid': errors[key] ? 'true' : undefined,
        'aria-describedby': errors[key] ? `${id}-error` : undefined,
    });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setErrors({});
        setSubmitting(true);
        try {
            const user = await register({ ...form, email: form.email.trim(), phone: form.phone.trim() || undefined });
            navigate(user.role === 'BUYER' ? '/buyer/dashboard' : '/supplier/marketplace', { replace: true });
        } catch (err) {
            const fields = fieldErrors(err);
            setErrors(fields);
            setError(Object.keys(fields).length ? 'Check the fields marked below.' : errorMessage(err, 'Could not create the account. Please try again.'));
            setSubmitting(false);
        }
    };

    return (
        <AuthLayout
            title="Create your account"
            subtitle="Post requests or send quotations, depending on the role you pick."
            footer={<>Already registered? <Link to="/login" className="link">Sign in</Link></>}
        >
            <form onSubmit={handleSubmit} className="panel panel-body space-y-5" noValidate>
                {error && <div className="alert alert-bad" role="alert">{error}</div>}

                <fieldset>
                    <legend className="label">I am a</legend>
                    <div className="grid sm:grid-cols-2 gap-2">
                        {ROLES.map((r) => (
                            <label
                                key={r.value}
                                className={`block p-3 border rounded-md cursor-pointer ${form.role === r.value ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface hover:bg-sunken'}`}
                            >
                                <input
                                    type="radio"
                                    name="role"
                                    value={r.value}
                                    checked={form.role === r.value}
                                    onChange={set('role')}
                                    className="mr-2 accent-brand"
                                />
                                <span className="font-semibold text-sm">{r.title}</span>
                                <span className="block text-sm text-muted mt-0.5 ml-5">{r.text}</span>
                            </label>
                        ))}
                    </div>
                    {errors.role && <p className="field-error">{errors.role}</p>}
                </fieldset>

                <div className="grid sm:grid-cols-2 gap-4">
                    <Field id="name" label="Your name" error={errors.name}>
                        <input {...inputProps('name')} type="text" autoComplete="name" required />
                    </Field>
                    <Field id="companyName" label="Company" error={errors.companyName}>
                        <input {...inputProps('companyName')} type="text" autoComplete="organization" required />
                    </Field>
                </div>

                <Field id="email" label="Work email" error={errors.email}>
                    <input {...inputProps('email')} type="email" autoComplete="email" required />
                </Field>

                <div className="grid sm:grid-cols-2 gap-4">
                    <Field id="password" label="Password" error={errors.password} hint="At least 8 characters.">
                        <input {...inputProps('password')} type="password" autoComplete="new-password" required minLength={8} />
                    </Field>
                    <Field id="phone" label="Phone (optional)" error={errors.phone}>
                        <input {...inputProps('phone')} type="tel" autoComplete="tel" />
                    </Field>
                </div>

                <button type="submit" disabled={submitting} className="btn btn-primary btn-block">
                    {submitting ? 'Creating account…' : 'Create account'}
                </button>
            </form>
        </AuthLayout>
    );
}
