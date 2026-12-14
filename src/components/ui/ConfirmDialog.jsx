import { useId, useRef } from 'react'
import Sheet from './Sheet'
import Button from './Button'

// "Are you sure?" for anything that cannot be undone. The confirm button is
// red; focus starts on Cancel so a stray Enter does no harm.
//   <ConfirmDialog open={asking} title="Delete this listing?"
//     message="This cannot be undone." confirmLabel="Delete listing"
//     onConfirm={remove} onCancel={() => setAsking(false)} loading={busy} />
export default function ConfirmDialog({
  open, title, message, children, confirmLabel = 'Delete', cancelLabel = 'Cancel',
  danger = true, loading = false, onConfirm, onCancel,
}) {
  const cancel = useRef(null)
  const messageId = useId()
  return (
    <Sheet
      open={open} onClose={onCancel} title={title} role="alertdialog" size="sm"
      dismissable={!loading} initialFocusRef={cancel} describedById={message ? messageId : undefined}
      footer={(
        <>
          <Button ref={cancel} variant="secondary" onClick={onCancel} disabled={loading}>{cancelLabel}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      )}
    >
      {message && <p id={messageId}>{message}</p>}
      {children}
    </Sheet>
  )
}
