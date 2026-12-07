import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { rulesAnalysisService } from '@/services/analysisService';

describe('Spastata Frontend Workflow', () => {
  const writeTextMock = vi.fn().mockResolvedValue(undefined);
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    writeTextMock.mockClear();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    URL.createObjectURL = vi.fn(() => 'blob:mock-brief');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('validates empty request input and displays accessible error alert', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    expect(screen.getByText('Spastata')).toBeInTheDocument();
    expect(screen.getByText('Stateless session')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Request text is required/i);
  });

  it('supports project type selection, scenario loading, analysis, classification filtering, and keyboard tabs', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    const select = screen.getByLabelText(/Project type/i);
    fireEvent.change(select, { target: { value: 'app' } });
    expect(select).toHaveValue('app');

    fireEvent.click(screen.getByRole('button', { name: 'Vague website' }));
    expect(select).toHaveValue('website');

    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    expect(await screen.findByTestId('original-request-text')).toHaveTextContent(
      /We need a modern, simple website for our bakery quickly/i,
    );

    const confirmedTab = screen.getByRole('tab', { name: /Confirmed/i });
    const unclearTab = screen.getByRole('tab', { name: /Unclear/i });
    const missingTab = screen.getByRole('tab', { name: /Missing/i });

    expect(confirmedTab).toBeInTheDocument();
    expect(unclearTab).toBeInTheDocument();
    expect(missingTab).toBeInTheDocument();

    // Keyboard arrow navigation between classification tabs
    confirmedTab.focus();
    fireEvent.keyDown(confirmedTab, { key: 'ArrowRight' });
    expect(unclearTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByText('Verified quote').length).toBeGreaterThan(0);

    fireEvent.click(missingTab);
    expect(screen.getAllByText('Status: To be confirmed').length).toBeGreaterThan(0);

    // Keyboard arrow navigation between workspace tabs
    const analysisTab = screen.getByRole('tab', { name: /Analysis & Quotes/i });
    const briefTab = screen.getByRole('tab', { name: /Project Brief/i });
    analysisTab.focus();
    fireEvent.keyDown(analysisTab, { key: 'ArrowRight' });
    expect(briefTab).toHaveAttribute('aria-selected', 'true');
  });

  it('allows editing requirements, brief, deliverables checklist, questions, and exporting', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    fireEvent.click(screen.getByRole('button', { name: 'Explicit dates & scope' }));
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));
    await screen.findByTestId('original-request-text');

    // Edit a confirmed requirement
    fireEvent.click(screen.getByRole('tab', { name: /^Confirmed/i }));
    const editButtons = screen.getAllByRole('button', { name: /^Edit /i });
    fireEvent.click(editButtons[0]!);
    const labelInput = screen.getByLabelText('Requirement description');
    fireEvent.change(labelInput, { target: { value: '8-page marketing website redesign' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('8-page marketing website redesign')).toBeInTheDocument();

    // Switch to Project Brief and edit overview + export + reset
    fireEvent.click(screen.getByRole('tab', { name: /Project Brief/i }));
    const overviewInput = screen.getByLabelText('Project overview');
    fireEvent.change(overviewInput, {
      target: { value: 'Updated brief overview for client sign-off.' },
    });
    const preview = screen.getByLabelText('Rendered brief preview');
    expect(
      within(preview).getByText('Updated brief overview for client sign-off.'),
    ).toBeInTheDocument();

    // Export plain text & Markdown reflecting latest edit
    fireEvent.click(screen.getByRole('button', { name: /Copy plain text/i }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(1));
    expect(writeTextMock.mock.calls[0]?.[0]).toContain(
      'Updated brief overview for client sign-off.',
    );

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    fireEvent.click(screen.getByRole('button', { name: /Export \.md/i }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();

    // Reset brief draft
    fireEvent.click(screen.getByRole('button', { name: /Reset to generated draft/i }));
    expect(screen.getByLabelText('Project overview')).not.toHaveValue(
      'Updated brief overview for client sign-off.',
    );

    // Deliverables checklist interaction
    fireEvent.click(screen.getByRole('tab', { name: /Deliverables/i }));
    fireEvent.change(screen.getByLabelText('Add deliverable item'), {
      target: { value: 'SEO redirect map' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
    const newCheckbox = screen.getByLabelText('SEO redirect map');
    fireEvent.click(newCheckbox);
    expect(newCheckbox).toBeChecked();

    // Client questions editing & copying
    fireEvent.click(screen.getByRole('button', { name: 'Vague website' }));
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));
    await screen.findByTestId('original-request-text');

    fireEvent.click(screen.getByRole('tab', { name: /Client Questions/i }));
    fireEvent.click(screen.getByRole('button', { name: /Copy all/i }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(2));

    const editQuestionBtn = screen.getAllByRole('button', { name: /Edit question/i })[0]!;
    fireEvent.click(editQuestionBtn);
    const editQuestionInput = screen.getByLabelText('Edit client question');
    fireEvent.change(editQuestionInput, {
      target: { value: 'Please confirm domain registrar access?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('Please confirm domain registrar access?')).toBeInTheDocument();
  });

  it('supports explicit deterministic Demo mode and offline recovery when API fails', async () => {
    const failingService = {
      analyze: vi.fn().mockRejectedValue(new Error('API unreachable')),
    };

    render(<App analysisService={failingService} />);

    fireEvent.click(screen.getByRole('button', { name: 'Vague website' }));
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/API unreachable/i);

    fireEvent.click(screen.getByRole('button', { name: /Run rules-only offline/i }));
    expect(
      await screen.findByText(/Demo mode \(offline deterministic rules\)/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Run Demo/i }));
    expect(await screen.findByTestId('original-request-text')).toHaveTextContent(
      /Build a modern website with 5 pages using React/i,
    );
  });

  it('supports Scenarios C & D: client reply merge and contradiction approval in the UI', async () => {
    render(<App analysisService={rulesAnalysisService} />);

    fireEvent.change(screen.getByLabelText(/Client request/i), {
      target: { value: 'Build a website for my clothing store. Build 5 pages.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyse/i }));
    await screen.findByTestId('original-request-text');

    fireEvent.click(screen.getByRole('tab', { name: /Client Reply/i }));
    fireEvent.change(screen.getByLabelText(/Client reply message/i), {
      target: { value: "Actually, we need 8 pages, and we'll provide the content." },
    });
    fireEvent.click(screen.getByRole('button', { name: /Review reply updates/i }));

    expect(screen.getByText('Contradiction')).toBeInTheDocument();
    expect(
      screen.getByText(/Original request stated "5 pages", while client reply states "8 pages"/i),
    ).toBeInTheDocument();

    // Approve contradiction update and content responsibility proposal
    fireEvent.click(screen.getByRole('button', { name: /Approve update/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /^Approve Content\/asset responsibility/i }),
    );

    // Verify Project Brief & Confirmed requirements updated
    fireEvent.click(screen.getByRole('tab', { name: /Analysis & Quotes/i }));
    fireEvent.click(screen.getByRole('tab', { name: /^Confirmed/i }));
    expect(screen.getByText('Explicit pages count: 8 pages')).toBeInTheDocument();
    expect(screen.queryByText('"5 pages"')).not.toBeInTheDocument();
  });
});
