import { useState, useEffect } from 'react';
import AppLayout from '@cloudscape-design/components/app-layout';
import TopNavigation from '@cloudscape-design/components/top-navigation';
import ContentLayout from '@cloudscape-design/components/content-layout';
import Container from '@cloudscape-design/components/container';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Box from '@cloudscape-design/components/box';
import ButtonGroup from '@cloudscape-design/components/button-group';
import Grid from '@cloudscape-design/components/grid';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import ChatBubble from '@cloudscape-design/chat-components/chat-bubble';
import Avatar from '@cloudscape-design/chat-components/avatar';
import SupportPromptGroup from '@cloudscape-design/chat-components/support-prompt-group';
import PromptInput from '@cloudscape-design/components/prompt-input';
import Alert from '@cloudscape-design/components/alert';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { invokeAgent } from './agentcore';
import { VERSION } from './version';
import './markdown.css';
import './chat.css';

interface AuthUser {
  email: string;
}

interface Message {
  type: 'user' | 'agent';
  content: string;
  timestamp: Date;
  feedback?: 'helpful' | 'not-helpful';
  feedbackSubmitting?: boolean;
}

interface MessageFeedback {
  [messageIndex: number]: {
    feedback?: 'helpful' | 'not-helpful';
    submitting?: boolean;
    showCopySuccess?: boolean;
  };
}

function App() {
  const isLocalDev = (import.meta as any).env.VITE_LOCAL_DEV === 'true';

  // All hooks declared at the top level to maintain consistent order
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [messageFeedback, setMessageFeedback] = useState<MessageFeedback>({});
  const [showSupportPrompts, setShowSupportPrompts] = useState(true);
  const [AuthModalComponent, setAuthModalComponent] = useState<any>(null);

  // Authentication effect
  useEffect(() => {
    console.log(`🚀 Frontend Version: ${VERSION}`);
    if (isLocalDev) {
      // Skip authentication in local development mode
      setCheckingAuth(false);
      setUser({ email: 'desarrollo-local@ejemplo.com' } as AuthUser);
    } else {
      checkAuth();
    }
  }, [isLocalDev]);

  // AuthModal loading effect
  useEffect(() => {
    if (!isLocalDev && showAuthModal && !AuthModalComponent) {
      import('./AuthModal').then(module => {
        setAuthModalComponent(() => module.default);
      });
    }
  }, [showAuthModal, AuthModalComponent, isLocalDev]);

  const checkAuth = async () => {
    if (isLocalDev) return;

    try {
      const { getCurrentUser } = await import('./auth');
      const currentUser = await getCurrentUser();
      setUser(currentUser);
    } catch (err) {
      setUser(null);
    } finally {
      setCheckingAuth(false);
    }
  };

  const handleSignOut = async () => {
    if (isLocalDev) return;

    try {
      const { signOut } = await import('./auth');
      signOut();
    } catch (err) {
      console.error('Error al cerrar sesión:', err);
    }
    setUser(null);
    setMessages([]);
  };

  const handleAuthSuccess = async () => {
    setShowAuthModal(false);
    await checkAuth();
  };

  const handleFeedback = async (messageIndex: number, feedbackType: 'helpful' | 'not-helpful') => {
    // Set submitting state
    setMessageFeedback(prev => ({
      ...prev,
      [messageIndex]: { ...prev[messageIndex], submitting: true }
    }));

    // Simulate feedback submission (you can add actual API call here)
    await new Promise(resolve => setTimeout(resolve, 500));

    // Set feedback submitted
    setMessageFeedback(prev => ({
      ...prev,
      [messageIndex]: { feedback: feedbackType, submitting: false }
    }));
  };

  const handleCopy = async (messageIndex: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);

      // Show success indicator
      setMessageFeedback(prev => ({
        ...prev,
        [messageIndex]: { ...prev[messageIndex], showCopySuccess: true }
      }));

      // Hide success indicator after 2 seconds
      setTimeout(() => {
        setMessageFeedback(prev => ({
          ...prev,
          [messageIndex]: { ...prev[messageIndex], showCopySuccess: false }
        }));
      }, 2000);
    } catch (err) {
      console.error('Error al copiar:', err);
    }
  };

  const cleanResponse = (response: string): string => {
    // Remove surrounding quotes if present
    let cleaned = response.trim();
    if ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
      cleaned = cleaned.slice(1, -1);
    }
    // Replace literal \n with actual newlines
    cleaned = cleaned.replace(/\\n/g, '\n');
    // Replace literal \t with actual tabs
    cleaned = cleaned.replace(/\\t/g, '\t');
    return cleaned;
  };

  const handleSupportPromptClick = (promptText: string) => {
    // Fill the prompt input with the selected text
    setPrompt(promptText);
    // Hide support prompts after selection
    setShowSupportPrompts(false);
  };

  const handleSendMessage = async () => {
    if (!isLocalDev && !user) {
      setShowAuthModal(true);
      return;
    }

    if (!prompt.trim()) {
      setError('Por favor, ingresa una pregunta');
      return;
    }

    // Hide support prompts when sending a message
    setShowSupportPrompts(false);

    const userMessage: Message = {
      type: 'user',
      content: prompt,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setLoading(true);
    setError('');
    const currentPrompt = prompt;
    setPrompt('');

    // Add a placeholder message for the streaming response
    const streamingMessageIndex = messages.length + 1;
    setMessages(prev => [...prev, {
      type: 'agent',
      content: '',
      timestamp: new Date()
    }]);

    try {
      let streamedContent = '';

      const data = await invokeAgent({
        prompt: currentPrompt,
        onChunk: (chunk: string) => {
          // Accumulate the streamed content
          streamedContent += chunk;

          // Update the last message with the streamed content
          setMessages(prev => {
            const updated = [...prev];
            updated[streamingMessageIndex] = {
              type: 'agent',
              content: streamedContent,
              timestamp: new Date()
            };
            return updated;
          });
        }
      });

      // Update with the final cleaned response
      const finalContent = cleanResponse(data.response || streamedContent);
      setMessages(prev => {
        const updated = [...prev];
        updated[streamingMessageIndex] = {
          type: 'agent',
          content: finalContent,
          timestamp: new Date()
        };
        return updated;
      });

      // Show support prompts after agent responds
      setShowSupportPrompts(true);
    } catch (err: any) {
      setError(err.message);
      // Remove the placeholder message on error
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  // Get contextual support prompts based on conversation
  const getSupportPrompts = () => {
    // Initial prompts when no messages
    if (messages.length === 0) {
      return [
        { id: 'calc', text: '¿Cuánto es 123 + 456?' },
        { id: 'weather', text: '¿Cómo está el clima hoy?' },
        { id: 'table', text: 'Crea una tabla comparativa de 3 servicios de AWS' },
        { id: 'math', text: 'Calcula 2048 * 1024 y explica el resultado' }
      ];
    }

    // Contextual prompts based on last message
    const lastMessage = messages[messages.length - 1];
    if (lastMessage.type === 'agent') {
      const content = lastMessage.content.toLowerCase();

      // After calculation
      if (content.includes('resultado') || content.includes('suma') || content.includes('cálculo')) {
        return [
          { id: 'another-calc', text: '¿Puedes hacer otro cálculo?' },
          { id: 'weather-follow', text: '¿Cómo está el clima?' },
          { id: 'explain', text: '¿Puedes explicar eso con más detalle?' }
        ];
      }

      // After weather
      if (content.includes('clima') || content.includes('soleado') || content.includes('°c')) {
        return [
          { id: 'calc-follow', text: '¿Cuánto es 999 + 111?' },
          { id: 'table-follow', text: 'Muéstrame una tabla con datos de ejemplo' },
          { id: 'thanks', text: '¡Gracias!' }
        ];
      }

      // After table
      if (content.includes('|') || content.includes('tabla')) {
        return [
          { id: 'another-table', text: 'Crea otra tabla con datos diferentes' },
          { id: 'calc-after-table', text: 'Calcula 15 * 12' },
          { id: 'format', text: '¿Puedes formatear eso de manera diferente?' }
        ];
      }
    }

    // Default follow-up prompts
    return [
      { id: 'more', text: 'Cuéntame más' },
      { id: 'calc-default', text: 'Haz un cálculo' },
      { id: 'weather-default', text: 'Consulta el clima' }
    ];
  };

  if (checkingAuth) {
    return (
      <>
        <TopNavigation
          identity={{
            href: "#",
            title: "Asistente IA con Amazon Bedrock AgentCore"
          }}
          utilities={[
            {
              type: "button",
              text: user ? `${user.email} | Cerrar Sesión` : "Iniciar Sesión",
              iconName: user ? "user-profile" : "lock-private",
              onClick: () => {
                if (user) {
                  handleSignOut();
                } else {
                  setShowAuthModal(true);
                }
              }
            }
          ]}
          i18nStrings={{
            overflowMenuTriggerText: "Más",
            overflowMenuTitleText: "Todas"
          }}
        />
        <AppLayout
          navigationHide={true}
          toolsHide={true}
          disableContentPaddings
          contentType="default"
          content={
            <ContentLayout defaultPadding>
              <Box textAlign="center" padding="xxl">
                <div className="animate-pulse">
                  <div className="gradient-text" style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>
                    Cargando...
                  </div>
                  <StatusIndicator type="loading">
                    Verificando autenticación
                  </StatusIndicator>
                </div>
              </Box>
            </ContentLayout>
          }
        />
      </>
    );
  }

  return (
    <>
      {!isLocalDev && AuthModalComponent && (
        <AuthModalComponent
          visible={showAuthModal}
          onDismiss={() => setShowAuthModal(false)}
          onSuccess={handleAuthSuccess}
        />
      )}
      <TopNavigation
        identity={{
          href: "#",
          title: isLocalDev
            ? "🚀 Asistente IA - Modo Desarrollo"
            : "🤖 Asistente IA con Amazon Bedrock"
        }}
        utilities={isLocalDev ? [
          {
            type: "button",
            text: "Desarrollo Local",
            iconName: "settings"
          }
        ] : [
          {
            type: "button",
            text: user ? `${user.email} | Cerrar Sesión` : "Iniciar Sesión",
            iconName: user ? "user-profile" : "lock-private",
            onClick: () => {
              if (user) {
                handleSignOut();
              } else {
                setShowAuthModal(true);
              }
            }
          }
        ]}
        i18nStrings={{
          overflowMenuTriggerText: "Más",
          overflowMenuTitleText: "Todas"
        }}
      />
      <AppLayout
        navigationHide={true}
        toolsHide={true}
        disableContentPaddings
        contentType="default"
        content={
          <ContentLayout defaultPadding>
            <Grid
              gridDefinition={[
                { colspan: { default: 12, xs: 1, s: 2 } },
                { colspan: { default: 12, xs: 10, s: 8 } },
                { colspan: { default: 12, xs: 1, s: 2 } }
              ]}
            >
              <div />
              <SpaceBetween size="l">
                {error && (
                  <Alert type="error" dismissible onDismiss={() => setError('')}>
                    {error}
                  </Alert>
                )}

                <Container className="modern-container chat-container">
                  <div className="chat-header">
                    <span className="gradient-text">💬 Conversación con IA</span>
                  </div>
                  
                  <div role="region" aria-label="Chat" className="chat-messages">
                    <SpaceBetween size="m">
                      {messages.length === 0 ? (
                        <Box textAlign="center" padding={{ vertical: 'xxl' }} color="text-body-secondary">
                          <div className="animate-fade-in">
                            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🤖</div>
                            <div className="gradient-text" style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>
                              ¡Hola! Soy tu asistente de IA
                            </div>
                            <p style={{ fontSize: '1.1rem', color: 'var(--color-petrol-blue)' }}>
                              Comienza una conversación escribiendo un mensaje abajo. 
                              Puedo ayudarte con cálculos, información del clima y mucho más.
                            </p>
                          </div>
                        </Box>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                          {messages.map((message, index) => {
                            const feedback = messageFeedback[index];
                            const isAgent = message.type === 'agent';

                            return (
                              <div key={index} className={`message-bubble animate-fade-in ${isAgent ? 'message-agent' : 'message-user'}`}>
                                {isAgent && (
                                  <Avatar
                                    ariaLabel="Asistente de IA generativa"
                                    tooltipText="Asistente de IA generativa"
                                    iconName="gen-ai"
                                    color="gen-ai"
                                  />
                                )}
                                <div style={{ flex: 1 }}>
                                  <ChatBubble
                                    type={message.type === 'user' ? 'outgoing' : 'incoming'}
                                    ariaLabel={`Mensaje de ${message.type === 'user' ? 'usuario' : 'asistente de IA'}`}
                                    avatar={message.type === 'user' ? <div /> : undefined}
                                  >
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm]}
                                      components={{
                                        // Style code blocks
                                        code: ({ className, children }: any) => {
                                          const inline = !className;
                                          return inline ? (
                                            <code style={{
                                              backgroundColor: 'var(--color-light-cyan)',
                                              color: 'var(--color-petrol-blue)',
                                              padding: '2px 6px',
                                              borderRadius: 'var(--radius-sm)',
                                              fontFamily: 'monospace',
                                              fontSize: '0.9em',
                                              border: '1px solid rgba(0, 143, 208, 0.2)'
                                            }}>
                                              {children}
                                            </code>
                                          ) : (
                                            <pre style={{
                                              backgroundColor: 'var(--color-light-cyan)',
                                              padding: 'var(--space-md)',
                                              borderRadius: 'var(--radius-md)',
                                              overflow: 'auto',
                                              fontFamily: 'monospace',
                                              fontSize: '0.9em',
                                              border: '1px solid rgba(0, 143, 208, 0.2)',
                                              boxShadow: 'var(--shadow-sm)'
                                            }}>
                                              <code className={className}>
                                                {children}
                                              </code>
                                            </pre>
                                          );
                                        },
                                        // Style links
                                        a: ({ children, href }: any) => (
                                          <a href={href} style={{ 
                                            color: 'var(--color-bright-blue)',
                                            textDecoration: 'none',
                                            borderBottom: '1px solid var(--color-bright-blue)'
                                          }} target="_blank" rel="noopener noreferrer">
                                            {children}
                                          </a>
                                        ),
                                        // Style lists
                                        ul: ({ children }: any) => (
                                          <ul style={{ 
                                            marginLeft: '20px', 
                                            marginTop: '8px', 
                                            marginBottom: '8px',
                                            listStyleType: '🔹'
                                          }}>
                                            {children}
                                          </ul>
                                        ),
                                        ol: ({ children }: any) => (
                                          <ol style={{ 
                                            marginLeft: '20px', 
                                            marginTop: '8px', 
                                            marginBottom: '8px' 
                                          }}>
                                            {children}
                                          </ol>
                                        ),
                                        // Style paragraphs
                                        p: ({ children }: any) => (
                                          <p style={{ 
                                            marginTop: '8px', 
                                            marginBottom: '8px',
                                            lineHeight: '1.6'
                                          }}>
                                            {children}
                                          </p>
                                        ),
                                        // Style tables
                                        table: ({ children }: any) => (
                                          <table style={{
                                            width: '100%',
                                            borderCollapse: 'collapse',
                                            margin: '1rem 0',
                                            backgroundColor: 'var(--color-white)',
                                            borderRadius: 'var(--radius-sm)',
                                            overflow: 'hidden',
                                            boxShadow: 'var(--shadow-sm)'
                                          }}>
                                            {children}
                                          </table>
                                        ),
                                        th: ({ children }: any) => (
                                          <th style={{
                                            background: 'var(--gradient-primary)',
                                            color: 'var(--color-white)',
                                            padding: 'var(--space-sm)',
                                            textAlign: 'left',
                                            fontWeight: '600'
                                          }}>
                                            {children}
                                          </th>
                                        ),
                                        td: ({ children }: any) => (
                                          <td style={{
                                            padding: 'var(--space-sm)',
                                            borderBottom: '1px solid var(--color-light-cyan)'
                                          }}>
                                            {children}
                                          </td>
                                        )
                                      }}
                                    >
                                      {message.content}
                                    </ReactMarkdown>
                                  </ChatBubble>

                                  {isAgent && (
                                    <div style={{ marginTop: '8px' }}>
                                      <ButtonGroup
                                        variant="icon"
                                        ariaLabel="Acciones del mensaje"
                                        items={[
                                          {
                                            type: 'icon-button',
                                            id: 'thumbs-up',
                                            iconName: feedback?.feedback === 'helpful' ? 'thumbs-up-filled' : 'thumbs-up',
                                            text: 'Útil',
                                            disabled: feedback?.submitting || !!feedback?.feedback,
                                            loading: feedback?.submitting && feedback?.feedback !== 'not-helpful',
                                            disabledReason: feedback?.feedback === 'helpful'
                                              ? 'Ya se envió feedback "Útil".'
                                              : feedback?.feedback === 'not-helpful'
                                                ? 'Opción "Útil" no disponible después de enviar "No útil".'
                                                : undefined,
                                          },
                                          {
                                            type: 'icon-button',
                                            id: 'thumbs-down',
                                            iconName: feedback?.feedback === 'not-helpful' ? 'thumbs-down-filled' : 'thumbs-down',
                                            text: 'No útil',
                                            disabled: feedback?.submitting || !!feedback?.feedback,
                                            loading: feedback?.submitting && feedback?.feedback !== 'helpful',
                                            disabledReason: feedback?.feedback === 'not-helpful'
                                              ? 'Ya se envió feedback "No útil".'
                                              : feedback?.feedback === 'helpful'
                                                ? 'Opción "No útil" no disponible después de enviar "Útil".'
                                                : undefined,
                                          },
                                          {
                                            type: 'icon-button',
                                            id: 'copy',
                                            iconName: 'copy',
                                            text: 'Copiar',
                                            popoverFeedback: feedback?.showCopySuccess ? (
                                              <StatusIndicator type="success">
                                                ¡Copiado!
                                              </StatusIndicator>
                                            ) : undefined,
                                          }
                                        ]}
                                        onItemClick={({ detail }) => {
                                          if (detail.id === 'thumbs-up') {
                                            handleFeedback(index, 'helpful');
                                          } else if (detail.id === 'thumbs-down') {
                                            handleFeedback(index, 'not-helpful');
                                          } else if (detail.id === 'copy') {
                                            handleCopy(index, message.content);
                                          }
                                        }}
                                      />
                                      {feedback?.feedback && (
                                        <Box margin={{ top: 'xs' }} color="text-status-info" fontSize="body-s">
                                          Feedback enviado
                                        </Box>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {loading && (
                            <div className="typing-indicator animate-fade-in">
                              <Avatar
                                ariaLabel="Asistente de IA generativa"
                                tooltipText="Asistente de IA generativa"
                                iconName="gen-ai"
                                color="gen-ai"
                                loading={true}
                              />
                              <span>Generando respuesta</span>
                              <div className="typing-dots">
                                <div className="typing-dot"></div>
                                <div className="typing-dot"></div>
                                <div className="typing-dot"></div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </SpaceBetween>
                  </div>

                  {showSupportPrompts && !loading && (
                    <div className="prompt-suggestions">
                      <SupportPromptGroup
                        onItemClick={({ detail }) => handleSupportPromptClick(
                          getSupportPrompts().find(p => p.id === detail.id)?.text || ''
                        )}
                        ariaLabel="Sugerencias de preguntas"
                        alignment="horizontal"
                        items={getSupportPrompts()}
                      />
                    </div>
                  )}

                  <div className="input-container">
                    <PromptInput
                      value={prompt}
                      onChange={({ detail }) => setPrompt(detail.value)}
                      onAction={handleSendMessage}
                      placeholder="Escribe tu pregunta aquí..."
                      actionButtonAriaLabel="Enviar mensaje"
                      actionButtonIconName="send"
                      disabled={loading}
                    />
                  </div>
                </Container>
              </SpaceBetween>
              <div />
            </Grid>
          </ContentLayout>
        }
      />
    </>
  );
}

export default App;
