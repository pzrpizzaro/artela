import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { NumPad } from '../ui/NumPad';
import { ProjectsScreen } from './Projects';
import { ProjectScreen } from './Project';
import { ExecuteScreen } from './Execute';
import { DeviceScreen } from './Device';
import { SettingsScreen } from './Settings';
import { useData } from '../store/data';
import { useSettings } from '../store/settings';
import { useExec } from '../store/exec';
import { resetDb } from '../store/db';
import { ConfigScreen } from './Config';
import { useDevice } from '../store/device';
import { DeviceBanner, SoftEstopButton } from '../ui/deviceUi';
import { DEFAULT_CONFIG, type StatusMsg } from '../device/protocol';

beforeEach(async () => {
  await resetDb();
  await useData.getState().load();
  await useSettings.getState().load();
  useExec.getState().reset();
  location.hash = '';
});

describe('NumPad', () => {
  it('evaluates expressions live and submits mm', () => {
    const onSubmit = vi.fn();
    render(<NumPad open title="Lungime" onSubmit={onSubmit} onClose={() => {}} />);
    const input = screen.getByLabelText('Expresie lungime');
    fireEvent.change(input, { target: { value: '600-2*18' } });
    expect(screen.getByText('= 564 mm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onSubmit).toHaveBeenCalledWith(564);
  });
  it('keys build the expression and invalid input disables OK', () => {
    const onSubmit = vi.fn();
    render(<NumPad open title="L" onSubmit={onSubmit} onClose={() => {}} max={2130} />);
    for (const k of ['7', '4', '2', 'virgulă zecimală', '5']) fireEvent.click(screen.getByRole('button', { name: k }));
    expect(screen.getByLabelText('Expresie lungime')).toHaveValue('742,5');
    fireEvent.click(screen.getByRole('button', { name: '×' }));
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Expresie lungime'), { target: { value: '3000' } });
    expect(screen.getByText(/Maxim/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'OK' })).toBeDisabled();
  });
  it('inch mode accepts mixed fractions', () => {
    useSettings.setState({ units: 'in' });
    const onSubmit = vi.fn();
    render(<NumPad open title="L" onSubmit={onSubmit} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Expresie lungime'), { target: { value: '29 3/16' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(onSubmit.mock.calls[0][0]).toBeCloseTo(29.1875 * 25.4, 2);
    useSettings.setState({ units: 'mm' });
  });
});

describe('Projects screen', () => {
  it('shows empty state, loads the sample and searches', async () => {
    render(<ProjectsScreen />);
    expect(screen.getByText('Niciun proiect încă')).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Încarcă exemplu/ })));
    expect(useData.getState().projects).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Corp bucătărie 60' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Caută'), { target: { value: 'nimic-de-gasit' } });
    expect(screen.getByText('Niciun proiect găsit')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Caută'), { target: { value: 'demo srl' } });
    expect(screen.getByRole('link', { name: 'Corp bucătărie 60' })).toBeInTheDocument();
  });
});

describe('Project screen', () => {
  it('lists parts with cut length and stop position after edge-banding deduction', async () => {
    const p = await useData.getState().createProject({ name: 'Cant', dimensionMode: 'final' });
    await useData.getState().addPart(p.id, { name: 'Raft', length: 600, bandA: 2, bandB: 2, quantity: 3 });
    render(<ProjectScreen id={p.id} tab="parts" />);
    const table = screen.getByRole('table', { name: 'Listă de debitare' });
    const row = within(table).getAllByRole('button', { name: 'Editează Raft' })[0].closest('tr')!;
    expect(row).toHaveTextContent('596');
    expect(row).toHaveTextContent('× 3');
  });
  it('optimizer tab shows bar diagrams (Pro via app license)', async () => {
    const { makeKey } = await import('../domain/license');
    useSettings.setState({ licenseKey: makeKey('AB23CD45') });
    const p = await useData.getState().createProject({ name: 'Opt', dimensionMode: 'cut', stock: [{ id: 's', length: 2440, quantity: null, price: 100 }] });
    await useData.getState().addPart(p.id, { name: 'A', length: 1200, quantity: 2 });
    render(<ProjectScreen id={p.id} tab="optimize" />);
    expect(screen.getByText('Bare folosite').nextSibling).toHaveTextContent('1');
    expect(screen.getByRole('list', { name: 'Diagrame de debitare' })).toBeInTheDocument();
    useSettings.setState({ licenseKey: '' });
  });
  it('optimizer is gated without Pro', async () => {
    const p = await useData.getState().createProject({ name: 'Gate' });
    render(<ProjectScreen id={p.id} tab="optimize" />);
    expect(screen.getByText('Această funcție face parte din pachetul Pro.')).toBeInTheDocument();
  });
});

describe('Execute screen', () => {
  it('shows the current piece and disables MOVE when not connected', async () => {
    const p = await useData.getState().createProject({ name: 'Exec', dimensionMode: 'cut' });
    await useData.getState().addPart(p.id, { name: 'Raft', length: 742.5, quantity: 4 });
    render(<ExecuteScreen id={p.id} />);
    expect(await screen.findByText('Piesa 1/1')).toBeInTheDocument();
    expect(screen.getByTestId('target')).toHaveTextContent('742,5');
    expect(screen.getByRole('button', { name: 'MUTĂ' })).toBeDisabled();
    expect(screen.getByText('Dispozitivul nu este conectat.')).toBeInTheDocument();
  });
});

describe('Device & settings screens', () => {
  it('device mode shows host and pairing token fields', () => {
    render(<DeviceScreen />);
    fireEvent.click(screen.getByRole('radio', { name: /Opritor real/ }));
    expect(screen.getByLabelText('Adresă IP / gazdă')).toBeInTheDocument();
    expect(screen.getByLabelText('Token de asociere (parola dispozitivului)')).toBeInTheDocument();
    // the token flow is explained: device password = token, nothing is sent before hello
    expect(screen.getByTestId('auth-help')).toHaveTextContent(/hello/);
  });
  it('switches language to English', () => {
    render(<SettingsScreen />);
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    useSettings.setState({ lang: 'ro' });
  });
});

describe('device diagnostics UI (PROTOCOL v1)', () => {
  const status = (p: Partial<StatusMsg>): StatusMsg => ({ t: 'status', state: 'idle', pos: 500, target: null, homed: true, interlock: false, confirmRequired: false, ...p });
  beforeEach(() => {
    useDevice.setState({ conn: 'connected', mode: 'device', status: status({}), info: null, cfg: DEFAULT_CONFIG, safetyLog: null, lastEstopSrc: null, authError: false });
  });
  it('shows the fault reason from status.msg (banner + device screen)', () => {
    useDevice.setState({ status: status({ state: 'fault', msg: 'FAULT: limita hardware atinsa' }) });
    render(<DeviceBanner />);
    expect(screen.getByTestId('fault-reason')).toHaveTextContent('limita hardware atinsa');
  });
  it('explains that a hardware E-STOP dropped the reference', () => {
    useDevice.setState({ status: status({ state: 'estop', homed: false, msg: 'E-STOP hardware activ' }), lastEstopSrc: 'hw' });
    render(<DeviceBanner />);
    expect(screen.getByRole('alert')).toHaveTextContent(/referința s-a pierdut/);
  });
  it('warns when info.proto is not 1', () => {
    useDevice.setState({ info: { t: 'info', fw: '2.0', hw: 'B', chipId: 'X', pro: false, proto: 2, cfg: DEFAULT_CONFIG } });
    render(<DeviceScreen />);
    expect(screen.getByTestId('proto-warning')).toHaveTextContent('(2)');
  });
  it('no protocol warning for proto 1', () => {
    useDevice.setState({ info: { t: 'info', fw: '1.0', hw: 'A', chipId: 'X', pro: false, proto: 1, cfg: DEFAULT_CONFIG } });
    render(<DeviceScreen />);
    expect(screen.queryByTestId('proto-warning')).toBeNull();
  });
  it('lists the safety log (getLog → safetyLog)', () => {
    useDevice.setState({ safetyLog: ['#1 3s event estop hw', '#1 9s reset din estop'] });
    render(<DeviceScreen />);
    const list = screen.getByTestId('safety-log');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list.firstElementChild).toHaveTextContent('reset din estop'); // newest first
  });
  it('software E-STOP needs a press-and-hold and sends estop (not stop)', async () => {
    vi.useFakeTimers();
    const cmd = vi.fn(async () => ({ t: 'ack' as const, id: 1, ok: true }));
    useDevice.setState({ cmd });
    render(<SoftEstopButton />);
    const b = screen.getByTestId('soft-estop');
    fireEvent.pointerDown(b);
    fireEvent.pointerUp(b); // a tap does nothing
    act(() => void vi.advanceTimersByTime(1000));
    expect(cmd).not.toHaveBeenCalled();
    fireEvent.pointerDown(b);
    act(() => void vi.advanceTimersByTime(700));
    expect(cmd).toHaveBeenCalledWith({ t: 'estop' });
    vi.useRealTimers();
  });
  it('config offers encoder presets (AS5311 / 5 µm DRO)', () => {
    render(<ConfigScreen />);
    const sel = screen.getByLabelText('Tip encoder') as HTMLSelectElement;
    expect(sel.value).toBe('as5311');
    fireEvent.change(sel, { target: { value: 'dro5um' } });
    expect(screen.getByLabelText('mm / impuls encoder')).toHaveValue('0.005');
    expect(screen.getByText(/AS5311/, { selector: 'option' })).toBeInTheDocument();
  });
});
