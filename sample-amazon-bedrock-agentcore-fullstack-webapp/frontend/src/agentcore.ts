// Note: Using direct HTTP calls to AgentCore with JWT bearer tokens
// as shown in AWS AgentCore documentation

import { VERSION } from './version';

const region = (import.meta as any).env.VITE_REGION || 'us-east-1';
const agentRuntimeArn = (import.meta as any).env.VITE_AGENT_RUNTIME_ARN;
const isLocalDev = (import.meta as any).env.VITE_LOCAL_DEV === 'true';
const localAgentUrl = (import.meta as any).env.VITE_AGENT_RUNTIME_URL || '/api';

export interface InvokeAgentRequest {
  prompt: string;
  onChunk?: (chunk: string) => void;
}

export interface InvokeAgentResponse {
  response: string;
}

export const invokeAgent = async (request: InvokeAgentRequest): Promise<InvokeAgentResponse> => {
  try {
    console.log('🔍 Environment check:', { 
      isLocalDev, 
      agentRuntimeArn: agentRuntimeArn ? 'SET' : 'NOT SET',
      region 
    });
    
    // Local development mode - call local AgentCore instance
    if (isLocalDev) {
      console.log('🏠 Using LOCAL development mode');
      console.log('Invoking local AgentCore:', { url: localAgentUrl });
      console.log('Request payload:', { prompt: request.prompt });

      const response = await fetch(`${localAgentUrl}/invocations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: request.prompt
        }),
      });

      console.log('Local AgentCore response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Local AgentCore error response:', errorText);
        throw new Error(`Local AgentCore invocation failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      // Check if streaming callback is provided
      if (request.onChunk && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let fullResponse = '';
        let buffer = '';

        try {
          console.log('🔄 Starting streaming response processing...');
          
          while (true) {
            console.log('📥 Reading next chunk...');
            const { done, value } = await reader.read();

            if (done) {
              console.log('✅ Streaming read completed');
              break;
            }

            const chunk = decoder.decode(value, { stream: true });
            console.log('📦 Received chunk:', chunk);
            buffer += chunk;

            // Process complete SSE messages in the buffer
            const lines = buffer.split('\n');
            // Keep the last incomplete line in the buffer
            buffer = lines.pop() || '';

            console.log(`🔍 Processing ${lines.length} lines from buffer`);
            for (const line of lines) {
              console.log('📝 Processing line:', line);
              
              if (line.startsWith('data: ')) {
                const data = line.slice(6); // Remove 'data: ' prefix
                console.log('📊 Extracted data:', data);

                // Skip empty data or [DONE] markers
                if (!data.trim() || data.trim() === '[DONE]') {
                  console.log('⏭️ Skipping empty or DONE marker');
                  continue;
                }

                // Try to parse as JSON
                try {
                  const parsed = JSON.parse(data);
                  console.log('Parsed JSON:', parsed);
                  
                  // Extract text content from different possible response formats
                  let textContent = '';
                  if (typeof parsed === 'string') {
                    textContent = parsed;
                  } else if (parsed && typeof parsed === 'object') {
                    // Try different common response field names
                    textContent = parsed.response || 
                                 parsed.content || 
                                 parsed.text || 
                                 parsed.message || 
                                 parsed.output || 
                                 parsed.body ||
                                 parsed.result ||
                                 parsed.answer ||
                                 parsed.completion ||
                                 parsed.delta?.text ||
                                 parsed.choices?.[0]?.delta?.content ||
                                 parsed.choices?.[0]?.message?.content ||
                                 parsed.choices?.[0]?.text ||
                                 '';
                    
                    // If still no text found, try nested data structure
                    if (!textContent && parsed.data) {
                      textContent = parsed.data.response || 
                                   parsed.data.content || 
                                   parsed.data.text || 
                                   '';
                    }
                    
                    // Log what we found
                    if (!textContent) {
                      console.log('No text content found in parsed object. Available keys:', Object.keys(parsed));
                    }
                  }
                  
                  if (textContent) {
                    console.log('Found text content:', textContent);
                    fullResponse += textContent;
                    request.onChunk(textContent);
                  }
                } catch (parseError) {
                  console.log('JSON parse failed, treating as plain text:', parseError);
                  // If not JSON, treat as plain text
                  if (data.trim()) {
                    console.log('Using plain text:', data);
                    fullResponse += data;
                    request.onChunk(data);
                  }
                }
              } else if (line.trim()) {
                // Handle non-SSE formatted lines
                console.log('Non-SSE line:', line);
                fullResponse += line + '\n';
                request.onChunk(line + '\n');
              }
            }
          }

          console.log('Streaming completed. Full response:', fullResponse);
          
          // If we didn't get any response content, provide a helpful message
          if (!fullResponse.trim()) {
            fullResponse = 'No se recibió respuesta del agente. Por favor, intenta de nuevo.';
          }
          
          return { response: fullResponse };
        } catch (streamError: any) {
          console.error('💥 Streaming error:', streamError);
          console.error('💥 Error stack:', streamError.stack);
          console.error('💥 Error name:', streamError.name);
          console.error('💥 Error message:', streamError.message);
          return { response: `Error durante el streaming v2.2.0: ${streamError.message}` };
        } finally {
          console.log('🔒 Releasing reader lock');
          if (reader) {
            reader.releaseLock();
          }
        }
      }

      // Non-streaming mode (backward compatibility)
      let data;
      try {
        data = await response.json();
        console.log('Local AgentCore response data:', data);
      } catch (parseError) {
        console.error('Failed to parse JSON response:', parseError);
        const textResponse = await response.text();
        console.log('Raw response text:', textResponse);
        throw new Error(`Invalid JSON response from local AgentCore: ${textResponse}`);
      }

      // Handle different response formats from AgentCore
      let responseText = '';
      if (typeof data === 'string') {
        responseText = data;
      } else if (data && typeof data === 'object') {
        // Try different common response field names
        responseText = data.response || 
                     data.content || 
                     data.text || 
                     data.message || 
                     data.output ||
                     data.body ||
                     data.result ||
                     data.answer ||
                     data.completion ||
                     '';
        
        // If still no text found, try to extract from nested objects
        if (!responseText && data.choices && Array.isArray(data.choices) && data.choices[0]) {
          responseText = data.choices[0].message?.content || 
                        data.choices[0].text || 
                        data.choices[0].delta?.content || 
                        '';
        }
        
        // If still no text found, try other nested structures
        if (!responseText && data.data) {
          responseText = data.data.response || 
                        data.data.content || 
                        data.data.text || 
                        '';
        }
        
        // Last resort: if it's still an object, convert to string but log it for debugging
        if (!responseText) {
          console.warn('Could not extract text from response object. Full object:', data);
          console.warn('Available keys:', Object.keys(data));
          
          // Try to find any string value in the object
          for (const [key, value] of Object.entries(data)) {
            if (typeof value === 'string' && value.trim().length > 0) {
              console.log(`Using field "${key}" as response text:`, value);
              responseText = value;
              break;
            }
          }
          
          // If still nothing, provide a helpful error message
          if (!responseText) {
            responseText = `Error: No se pudo extraer texto de la respuesta. Estructura recibida: ${JSON.stringify(data, null, 2)}`;
          }
        }
      } else {
        responseText = 'No response from agent';
      }

      console.log('Final response text:', responseText);

      return {
        response: responseText
      };
    }

    console.log('☁️ Using AWS production mode');
    // Production mode - call AWS AgentCore
    // Check if runtime ARN is available
    if (!agentRuntimeArn) {
      throw new Error('AgentCore Runtime ARN not configured. Please check deployment.');
    }

    // Get JWT access token from Cognito (required for AgentCore as per AWS documentation)
    const { getAccessToken } = await import('./auth');
    const jwtToken = await getAccessToken();
    if (!jwtToken) {
      throw new Error('Not authenticated - no access token available');
    }

    // URL encode the agent runtime ARN for the API call (as per AWS documentation)
    const encodedAgentRuntimeArn = encodeURIComponent(agentRuntimeArn);

    // Use the correct AgentCore endpoint format from AWS documentation
    const url = `https://bedrock-agentcore.${region}.amazonaws.com/runtimes/${encodedAgentRuntimeArn}/invocations?qualifier=DEFAULT`;

    console.log('Invoking AgentCore directly:', { url, agentRuntimeArn, region });
    console.log('Request payload:', { prompt: request.prompt });
    console.log(`🔧 AgentCore Frontend v${VERSION} - Enhanced Logging`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwtToken}`,
        'X-Amzn-Bedrock-AgentCore-Runtime-Session-Id': `testsession${Date.now()}${Math.random().toString(36).substring(2, 15)}`,
        'X-Amzn-Trace-Id': `trace-${Date.now()}`,
      },
      body: JSON.stringify({
        prompt: request.prompt
      }),
    });

    console.log('AgentCore response status:', response.status);
    console.log('AgentCore response headers:', Object.fromEntries(response.headers.entries()));
    console.log('🔍 Checking if streaming callback is provided:', !!request.onChunk);
    console.log('🔍 Checking if response has body:', !!response.body);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('AgentCore error response:', errorText);
      throw new Error(`AgentCore invocation failed: ${response.status} ${response.statusText} - ${errorText}`);
    }

    // Check if streaming callback is provided
    if (request.onChunk && response.body) {
      console.log('✅ Starting streaming mode...');
      console.log('🔧 About to create reader and decoder...');
      
      let reader;
      let decoder;
      
      try {
        reader = response.body.getReader();
        console.log('✅ Reader created successfully');
        decoder = new TextDecoder();
        console.log('✅ Decoder created successfully');
      } catch (setupError: any) {
        console.error('💥 Error setting up reader/decoder:', setupError);
        return { response: `Error configurando streaming: ${setupError.message}` };
      }

      let fullResponse = '';
      let buffer = '';

      try {
        console.log('🔄 Starting AWS streaming response processing...');
        
        while (true) {
          console.log('📥 Reading next AWS chunk...');
          const { done, value } = await reader.read();

          if (done) {
            console.log('✅ AWS streaming read completed');
            break;
          }

          const chunk = decoder.decode(value, { stream: true });
          console.log('📦 Received AWS chunk:', chunk);
          buffer += chunk;

          // Process complete SSE messages in the buffer
          const lines = buffer.split('\n');
          // Keep the last incomplete line in the buffer
          buffer = lines.pop() || '';

          console.log(`🔍 Processing ${lines.length} AWS lines from buffer`);
          for (const line of lines) {
            console.log('📝 Processing AWS line:', line);
            
            if (line.startsWith('data: ')) {
              const data = line.slice(6); // Remove 'data: ' prefix
              console.log('📊 Extracted AWS data:', data);

              // Skip empty data or [DONE] markers
              if (!data.trim() || data.trim() === '[DONE]') {
                continue;
              }

              // Try to parse as JSON
              try {
                const parsed = JSON.parse(data);
                
                // Extract text content from different possible response formats
                let textContent = '';
                if (typeof parsed === 'string') {
                  textContent = parsed;
                } else if (parsed && typeof parsed === 'object') {
                  // Try different common response field names
                  textContent = parsed.response || 
                               parsed.content || 
                               parsed.text || 
                               parsed.message || 
                               parsed.output || 
                               parsed.body ||
                               parsed.result ||
                               parsed.answer ||
                               parsed.completion ||
                               parsed.delta?.text ||
                               parsed.choices?.[0]?.delta?.content ||
                               parsed.choices?.[0]?.message?.content ||
                               parsed.choices?.[0]?.text ||
                               '';
                  
                  // If still no text found, try nested data structure
                  if (!textContent && parsed.data) {
                    textContent = parsed.data.response || 
                                 parsed.data.content || 
                                 parsed.data.text || 
                                 '';
                  }
                }
                
                if (textContent) {
                  fullResponse += textContent;
                  request.onChunk(textContent);
                }
              } catch (parseError) {
                // If not JSON, treat as plain text
                if (data.trim()) {
                  fullResponse += data;
                  request.onChunk(data);
                }
              }
            }
          }
        }

        console.log('Streaming completed. Full response:', fullResponse);
        
        // If we got "An error occurred during streaming", it's likely a model access issue
        if (fullResponse.includes('An error occurred during streaming')) {
          const modelAccessError = `
🚨 ERROR DE ACCESO AL MODELO AWS BEDROCK 🚨

El modelo configurado 'global.anthropic.claude-haiku-4-5-20251001-v1:0' no está disponible en tu cuenta AWS.

SOLUCIONES:
1. Ve a AWS Bedrock Console → Model Access
2. Solicita acceso al modelo Claude Haiku 4.5
3. O configura un modelo diferente que esté disponible

Más información: https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html

Error técnico: ${fullResponse}
          `.trim();
          
          return { response: modelAccessError };
        }
        
        return { response: fullResponse };
      } finally {
        reader.releaseLock();
      }
    }

    console.log('⚠️ No streaming mode - using non-streaming fallback');
    // Non-streaming mode (backward compatibility)
    let data;
    try {
      data = await response.json();
      console.log('AgentCore response data:', data);
    } catch (parseError) {
      console.error('Failed to parse JSON response:', parseError);
      const textResponse = await response.text();
      console.log('Raw response text:', textResponse);
      throw new Error(`Invalid JSON response from AgentCore: ${textResponse}`);
    }

    // Handle different response formats from AgentCore
    let responseText = '';
    if (typeof data === 'string') {
      responseText = data;
    } else if (data && typeof data === 'object') {
      // Try different common response field names
      responseText = data.response || 
                   data.content || 
                   data.text || 
                   data.message || 
                   data.output ||
                   data.body ||
                   data.result ||
                   data.answer ||
                   data.completion ||
                   '';
      
      // If still no text found, try to extract from nested objects
      if (!responseText && data.choices && Array.isArray(data.choices) && data.choices[0]) {
        responseText = data.choices[0].message?.content || 
                      data.choices[0].text || 
                      data.choices[0].delta?.content || 
                      '';
      }
      
      // If still no text found, try other nested structures
      if (!responseText && data.data) {
        responseText = data.data.response || 
                      data.data.content || 
                      data.data.text || 
                      '';
      }
      
      // Last resort: if it's still an object, convert to string but log it for debugging
      if (!responseText) {
        console.warn('Could not extract text from response object. Full object:', data);
        console.warn('Available keys:', Object.keys(data));
        
        // Try to find any string value in the object
        for (const [key, value] of Object.entries(data)) {
          if (typeof value === 'string' && value.trim().length > 0) {
            console.log(`Using field "${key}" as response text:`, value);
            responseText = value;
            break;
          }
        }
        
        // If still nothing, provide a helpful error message
        if (!responseText) {
          responseText = `Error: No se pudo extraer texto de la respuesta. Estructura recibida: ${JSON.stringify(data, null, 2)}`;
        }
      }
    } else {
      responseText = 'No response from agent';
    }

    console.log('Final response text:', responseText);

    return {
      response: responseText
    };

  } catch (error: any) {
    console.error('AgentCore invocation error:', error);
    throw new Error(`Failed to invoke agent: ${error.message}`);
  }
};
