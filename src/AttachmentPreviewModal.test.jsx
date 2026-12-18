import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AttachmentPreviewModal from './AttachmentPreviewModal'

vi.mock('./lib/pdfPreview', () => ({
  loadPdfDocument: vi.fn(),
  renderPdfPageToDataUrl: vi.fn(),
}))

import { loadPdfDocument, renderPdfPageToDataUrl } from './lib/pdfPreview'

describe('AttachmentPreviewModal', () => {
  it('switches among four invoice PDFs independently of their pages and downloads the selected file', async () => {
    const attachments = [1, 2, 3, 4].map((number) => ({ name: `Maynor-${number}.pdf`, storagePath: `2/${number}.pdf`, lot: number <= 2 ? 'Lot 3' : 'Lot 4' }))
    const onGetUrl = vi.fn(async (attachment) => `https://example.test/${attachment.name}`)
    const onDownload = vi.fn()
    loadPdfDocument.mockResolvedValue({ numPages: 2 })
    renderPdfPageToDataUrl.mockImplementation(async (_pdf, page) => `data:image/png;base64,page${page}`)
    render(<AttachmentPreviewModal attachment={attachments[0]} attachments={attachments} onGetUrl={onGetUrl} onDownload={onDownload} onClose={vi.fn()} />)

    await screen.findByRole('img', { name: 'Maynor-1.pdf — page 1' })
    expect(screen.getByText('Invoice 1 of 4')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous invoice' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await screen.findByRole('img', { name: 'Maynor-1.pdf — page 2' })
    fireEvent.click(screen.getByRole('button', { name: 'Next invoice' }))
    await screen.findByRole('img', { name: 'Maynor-2.pdf — page 1' })
    expect(screen.getByText('Invoice 2 of 4')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Select invoice file'), { target: { value: '3' } })
    await screen.findByRole('img', { name: 'Maynor-4.pdf — page 1' })
    expect(screen.getByRole('button', { name: 'Next invoice' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Download a copy' }))
    expect(onDownload).toHaveBeenLastCalledWith(attachments[3])
    fireEvent.click(screen.getByRole('button', { name: 'Previous invoice' }))
    await screen.findByRole('img', { name: 'Maynor-3.pdf — page 1' })
    expect(onGetUrl).toHaveBeenCalledWith(attachments[2])
  })

  it('renders an attached PDF without loading a deferred preview module', async () => {
    const attachment = { name: 'Draw 10_2_2026.pdf', mimeType: 'application/pdf' }
    loadPdfDocument.mockResolvedValue({ numPages: 1 })
    renderPdfPageToDataUrl.mockResolvedValue('data:image/png;base64,cGFnZQ==')
    render(<AttachmentPreviewModal attachment={attachment} onGetUrl={vi.fn().mockResolvedValue('https://example.test/draw.pdf')} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'Draw 10_2_2026.pdf — page 1' })).toHaveAttribute('src', 'data:image/png;base64,cGFnZQ=='))
    expect(loadPdfDocument).toHaveBeenCalledWith('https://example.test/draw.pdf')
  })

  it('previews an image and offers download and close actions', async () => {
    const attachment = { name: 'permit.png', mimeType: 'image/png', storagePath: '2/permit.png' }
    const onGetUrl = vi.fn().mockResolvedValue('https://example.test/permit.png')
    const onDownload = vi.fn()
    const onClose = vi.fn()
    render(<AttachmentPreviewModal attachment={attachment} onGetUrl={onGetUrl} onDownload={onDownload} onClose={onClose} />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'permit.png' })).toHaveAttribute('src', 'https://example.test/permit.png'))
    expect(screen.getByRole('dialog')).toContainElement(document.querySelector('.document-preview-panel'))
    expect(document.querySelector('.document-preview-body')).toContainElement(screen.getByRole('img', { name: 'permit.png' }))
    expect(document.querySelector('.document-preview-actions')).toContainElement(screen.getByRole('button', { name: 'Download a copy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Download a copy' }))
    expect(onDownload).toHaveBeenCalledWith(attachment)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('previews an image when older attachment metadata has only a filename', async () => {
    const attachment = { name: 'receipt.jpg', storagePath: '2/receipt.jpg' }
    render(<AttachmentPreviewModal attachment={attachment} onGetUrl={vi.fn().mockResolvedValue('https://example.test/receipt.jpg')} onDownload={vi.fn()} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'receipt.jpg' })).toHaveAttribute('src', 'https://example.test/receipt.jpg'))
  })

  it('prints a temporary paid-watermark copy without changing the original attachment', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    const attachment = { name: 'invoice.png', mimeType: 'image/png', storagePath: '2/invoice.png' }
    render(<AttachmentPreviewModal
      attachment={attachment}
      paidWatermark={{ checkNumber: '1042', date: '2026-07-16', payee: 'Triangle Concrete', amount: '$1,250.75' }}
      onGetUrl={vi.fn().mockResolvedValue('https://example.test/invoice.png')}
      onClose={vi.fn()}
    />)

    await waitFor(() => expect(screen.getByRole('img', { name: 'invoice.png' })).toBeInTheDocument())
    expect(screen.getByText('PAID')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Print invoice with PAID watermark' }))

    const printable = await screen.findByLabelText('Printable paid copy of invoice.png')
    expect(printable).toHaveTextContent('PAID')
    expect(printable).toHaveTextContent('Check #1042 · 2026-07-16 · $1,250.75')
    expect(printable).toHaveTextContent('Triangle Concrete')
    await waitFor(() => expect(printSpy).toHaveBeenCalled())
    printSpy.mockRestore()
  })
})
