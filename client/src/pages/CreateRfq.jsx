import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import API, { errorMessage, fieldErrors } from '../api/api';
import { PageHeader } from '../components/ui';
import LotCard, { Crates, TimeLeft } from '../components/LotCard';
import { useAuth } from '../context/AuthContext';

const CATEGORIES = [
    'Electronics & Semiconductors',
    'Construction & Building Materials',
    'Packaging & Printing',
    'Raw Materials & Chemicals',
    'Logistics & Freight Services',
    'IT, Hardware & Networking',
    'Industrial Machinery',
    'Textiles & Apparel',
    'Healthcare & Medical Supplies',
    'Other Services',
];
const UNITS = ['Units', 'Pieces', 'Tons', 'Kilograms', 'Liters', 'Meters', 'Boxes', 'Hours'];

// Local calendar date as YYYY-MM-DD. (toISOString() is UTC and can be a day off.)
const localDate = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function Field({ id, label, error, hint, children, className = '' }) {
    return (
        <div className={className}>
            <label htmlFor={id} className="label">{label}</label>
            {children}
            {hint && !error && <p className="hint">{hint}</p>}
            {error && <p id={`${id}-error`} className="field-error">{error}</p>}
        </div>
    );
}

export default function CreateRfq() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [now] = useState(() => new Date().toISOString());
    const [form, setForm] = useState({
        title: '',
        description: '',
        category: CATEGORIES[0],
        quantity: '',
        unit: 'Units',
        deliveryLocation: '',
        deadline: localDate(14),
        targetBudget: '',
    });
    const [error, setError] = useState('');
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    const props = (key) => ({
        id: key,
        value: form[key],
        onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })),
        className: 'input',
        'aria-invalid': errors[key] ? 'true' : undefined,
        'aria-describedby': errors[key] ? `${key}-error` : undefined,
    });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setErrors({});
        setSubmitting(true);
        try {
            await API.post('/rfqs', {
                title: form.title,
                description: form.description,
                category: form.category,
                quantity: Number(form.quantity),
                unit: form.unit,
                deliveryLocation: form.deliveryLocation,
                // The request stays open until the end of the chosen day, local time.
                deadline: new Date(`${form.deadline}T23:59:59`).toISOString(),
                targetBudget: form.targetBudget === '' ? null : Number(form.targetBudget),
            });
            navigate('/buyer/dashboard');
        } catch (err) {
            const fields = fieldErrors(err);
            setErrors(fields);
            setError(Object.keys(fields).length ? 'Check the fields marked below.' : errorMessage(err, 'Could not create the RFQ.'));
            setSubmitting(false);
        }
    };

    return (
        <div className="space-y-6">
            <PageHeader title="Create an RFQ" subtitle="Describe what you need. Suppliers send quotations, and you compare them on your dashboard.">
                <Link to="/buyer/dashboard" className="btn btn-secondary">Cancel</Link>
            </PageHeader>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] items-start">
            <form onSubmit={handleSubmit} className="panel panel-body space-y-5" noValidate>
                {error && <div className="alert alert-bad" role="alert">{error}</div>}

                <Field id="title" label="What do you need?" error={errors.title} hint="For example: 5,000 lithium-ion battery cells, 18650 format.">
                    <input {...props('title')} type="text" required maxLength={150} />
                </Field>

                <Field id="description" label="Specifications" error={errors.description} hint="Materials, standards, certificates, packaging, anything a supplier needs to price it.">
                    <textarea {...props('description')} required maxLength={4000} />
                </Field>

                <div className="grid sm:grid-cols-2 gap-4">
                    <Field id="category" label="Category" error={errors.category}>
                        <select {...props('category')}>
                            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                        </select>
                    </Field>
                    <Field id="deliveryLocation" label="Delivery location" error={errors.deliveryLocation}>
                        <input {...props('deliveryLocation')} type="text" required maxLength={200} />
                    </Field>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                    <Field id="quantity" label="Quantity" error={errors.quantity}>
                        <input {...props('quantity')} type="number" min="1" step="1" inputMode="numeric" required />
                    </Field>
                    <Field id="unit" label="Unit" error={errors.unit}>
                        <select {...props('unit')}>
                            {UNITS.map((u) => <option key={u}>{u}</option>)}
                        </select>
                    </Field>
                    <Field id="targetBudget" label="Target budget (USD)" error={errors.targetBudget} hint="Optional. Suppliers can see it.">
                        <input {...props('targetBudget')} type="number" min="0.01" step="0.01" inputMode="decimal" />
                    </Field>
                </div>

                <Field id="deadline" label="Accept quotations until" error={errors.deadline} className="sm:max-w-xs">
                    <input {...props('deadline')} type="date" min={localDate(0)} required />
                </Field>

                <div className="flex justify-end gap-2 pt-2 border-t border-line">
                    <button type="submit" disabled={submitting} className="btn btn-primary mt-4">
                        {submitting ? 'Posting…' : 'Put it on the floor'}
                    </button>
                </div>
            </form>

            <aside className="lg:sticky lg:top-4" aria-label="Preview of your lot">
                <p className="kicker mb-2">How suppliers will see it</p>
                <LotCard
                    rfq={{ ...form, quantity: Number(form.quantity) || 0, targetBudget: Number(form.targetBudget) || null, buyer: { companyName: user?.companyName } }}
                    stage={<Crates total={0} />}
                >
                    {form.deadline && <TimeLeft from={now} to={`${form.deadline}T23:59:59`} />}
                </LotCard>
            </aside>
            </div>
        </div>
    );
}
