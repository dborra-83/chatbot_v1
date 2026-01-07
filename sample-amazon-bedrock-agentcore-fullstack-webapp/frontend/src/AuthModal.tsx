import { useState } from 'react';
import Modal from '@cloudscape-design/components/modal';
import Box from '@cloudscape-design/components/box';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import Alert from '@cloudscape-design/components/alert';
import { signUp, signIn, confirmSignUp } from './auth';
import './colors.css';

interface AuthModalProps {
  visible: boolean;
  onDismiss: () => void;
  onSuccess: () => void;
}

type AuthMode = 'signin' | 'signup' | 'confirm';

export default function AuthModal({ visible, onDismiss, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signIn(email, password);
      onSuccess();
      resetForm();
    } catch (err: any) {
      setError(err.message || 'Error al iniciar sesión');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    setLoading(true);
    setError('');
    try {
      await signUp(email, password);
      setMode('confirm');
      setError('');
    } catch (err: any) {
      setError(err.message || 'Error al registrarse');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    setError('');
    try {
      await confirmSignUp(email, confirmCode);
      await signIn(email, password);
      onSuccess();
      resetForm();
    } catch (err: any) {
      setError(err.message || 'Error al confirmar la cuenta');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setConfirmCode('');
    setMode('signin');
    setError('');
  };

  const handleDismiss = () => {
    resetForm();
    onDismiss();
  };

  const getModalTitle = () => {
    switch (mode) {
      case 'signin': return '🔐 Iniciar Sesión';
      case 'signup': return '📝 Crear Cuenta';
      case 'confirm': return '✉️ Confirmar Cuenta';
      default: return 'Autenticación';
    }
  };

  const getButtonText = () => {
    switch (mode) {
      case 'signin': return 'Iniciar Sesión';
      case 'signup': return 'Crear Cuenta';
      case 'confirm': return 'Confirmar';
      default: return 'Continuar';
    }
  };

  return (
    <Modal
      visible={visible}
      onDismiss={handleDismiss}
      header={getModalTitle()}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={handleDismiss}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={mode === 'signin' ? handleSignIn : mode === 'signup' ? handleSignUp : handleConfirm}
              loading={loading}
            >
              {getButtonText()}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <div style={{ 
        background: 'linear-gradient(135deg, var(--color-light-cyan) 0%, var(--color-white) 100%)',
        padding: 'var(--space-md)',
        borderRadius: 'var(--radius-md)',
        border: '1px solid rgba(0, 143, 208, 0.1)'
      }}>
        <SpaceBetween size="m">
          {error && (
            <Alert type="error" dismissible onDismiss={() => setError('')}>
              {error}
            </Alert>
          )}

          {mode === 'confirm' ? (
            <>
              <Alert type="info">
                📧 Se ha enviado un código de verificación a <strong>{email}</strong>. 
                Por favor, ingrésalo a continuación.
              </Alert>
              <FormField label="Código de Verificación" description="Ingresa el código de 6 dígitos que recibiste por email">
                <Input
                  value={confirmCode}
                  onChange={({ detail }) => setConfirmCode(detail.value)}
                  placeholder="123456"
                  inputMode="numeric"
                />
              </FormField>
            </>
          ) : (
            <>
              <Box textAlign="center" padding={{ bottom: 'm' }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>
                  {mode === 'signin' ? '👋' : '🚀'}
                </div>
                <div className="gradient-text" style={{ fontSize: '1.2rem', fontWeight: '600' }}>
                  {mode === 'signin' 
                    ? '¡Bienvenido de vuelta!' 
                    : '¡Únete a nosotros!'
                  }
                </div>
                <p style={{ color: 'var(--color-petrol-blue)', marginTop: '0.5rem' }}>
                  {mode === 'signin' 
                    ? 'Inicia sesión para continuar con tu asistente de IA' 
                    : 'Crea tu cuenta para comenzar a usar el asistente de IA'
                  }
                </p>
              </Box>

              <FormField 
                label="📧 Correo Electrónico" 
                description="Ingresa tu dirección de correo electrónico"
              >
                <Input
                  value={email}
                  onChange={({ detail }) => setEmail(detail.value)}
                  type="email"
                  placeholder="tu@email.com"
                />
              </FormField>

              <FormField 
                label="🔒 Contraseña" 
                description={mode === 'signup' 
                  ? "Mínimo 8 caracteres, incluye mayúsculas, minúsculas y números" 
                  : "Ingresa tu contraseña"
                }
              >
                <Input
                  value={password}
                  onChange={({ detail }) => setPassword(detail.value)}
                  type="password"
                  placeholder={mode === 'signup' ? "Crea una contraseña segura" : "Tu contraseña"}
                />
              </FormField>

              <Box textAlign="center" padding={{ top: 's' }}>
                {mode === 'signin' ? (
                  <div>
                    ¿No tienes una cuenta?{' '}
                    <Button 
                      variant="inline-link" 
                      onClick={() => setMode('signup')}
                      style={{ color: 'var(--color-bright-blue)' }}
                    >
                      Regístrate aquí
                    </Button>
                  </div>
                ) : (
                  <div>
                    ¿Ya tienes una cuenta?{' '}
                    <Button 
                      variant="inline-link" 
                      onClick={() => setMode('signin')}
                      style={{ color: 'var(--color-bright-blue)' }}
                    >
                      Inicia sesión
                    </Button>
                  </div>
                )}
              </Box>
            </>
          )}
        </SpaceBetween>
      </div>
    </Modal>
  );
}
