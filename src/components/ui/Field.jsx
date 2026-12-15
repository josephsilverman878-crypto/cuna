import { forwardRef, useId } from 'react'
import { AlertCircle } from 'lucide-react'

// A labelled form field: label, the control, an optional hint, and an error
// line. The control is told about the hint and the error (aria-describedby)
// and is marked invalid while there is an error.
//   <Field label="Email" type="email" value={v} onChange={...} error={err} />
//   <Field label="Borough" as="select" ...><option>...</option></Field>
//   <Field label="Move-in date">{(props) => <MyDatePicker {...props} />}</Field>
const Field = forwardRef(function Field(
  { label, hint, error, optional = false, as = 'input', id, className = '', inputClassName = '', children, ...rest }, ref) {
  const auto = useId()
  const fieldId = id || `f${auto}`
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [rest['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined
  const control = {
    id: fieldId,
    'aria-describedby': describedBy,
    'aria-invalid': error ? 'true' : undefined,
  }
  const Tag = as
  return (
    <div className={('field ' + className).trim()}>
      {label && (
        <label className="field-label" htmlFor={fieldId}>
          {label}{optional && <span className="field-optional"> (optional)</span>}
        </label>
      )}
      {typeof children === 'function'
        ? children(control)
        : as === 'input'
          ? <input ref={ref} className={('field-input ' + inputClassName).trim()} {...rest} {...control} />
          : <Tag ref={ref} className={('field-input ' + inputClassName).trim()} {...rest} {...control}>{children}</Tag>}
      {hint && <div className="field-hint" id={hintId}>{hint}</div>}
      {error && <div className="field-error" id={errorId} role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div>}
    </div>
  )
})

export default Field
