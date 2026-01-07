# Design Document

## Overview

Este documento describe el diseño para el despliegue automatizado de la aplicación web full-stack de Amazon Bedrock AgentCore. La solución implementa un sistema de despliegue completo que incluye un agente de IA con herramientas integradas, autenticación de usuarios, y una interfaz web moderna, todo desplegado en AWS usando infraestructura como código.

La aplicación utiliza una arquitectura serverless donde el frontend React se comunica directamente con AgentCore usando autenticación JWT, eliminando la necesidad de un backend intermedio.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    User[Usuario] --> CF[CloudFront]
    CF --> S3[S3 Static Website]
    S3 --> React[React App]
    
    React --> Cognito[Amazon Cognito]
    Cognito --> JWT[JWT Token]
    
    React --> AC[AgentCore Runtime]
    AC --> Agent[Strands Agent]
    Agent --> Tools[Calculator & Weather Tools]
    Agent --> Bedrock[Amazon Bedrock]
    
    subgraph "Build Pipeline"
        CB[CodeBuild] --> ECR[ECR Repository]
        ECR --> AC
    end
    
    subgraph "CDK Stacks"
        Stack1[AgentCoreInfra]
        Stack2[AgentCoreAuth] 
        Stack3[AgentCoreRuntime]
        Stack4[AgentCoreFrontend]
    end
```

### Deployment Flow

```mermaid
sequenceDiagram
    participant Dev as Desarrollador
    participant Script as Deploy Script
    participant CDK as AWS CDK
    participant AWS as AWS Services
    
    Dev->>Script: Ejecutar deploy-all
    Script->>Script: Verificar credenciales AWS
    Script->>Script: Verificar versión AWS CLI
    Script->>Script: Verificar disponibilidad AgentCore
    Script->>CDK: Bootstrap CDK
    Script->>CDK: Deploy AgentCoreInfra
    CDK->>AWS: Crear ECR, CodeBuild, IAM, S3
    Script->>CDK: Deploy AgentCoreAuth
    CDK->>AWS: Crear Cognito User Pool
    Script->>CDK: Deploy AgentCoreRuntime
    CDK->>AWS: Trigger CodeBuild
    AWS->>AWS: Build container image
    AWS->>AWS: Create AgentCore Runtime
    Script->>Script: Build frontend con config
    Script->>CDK: Deploy AgentCoreFrontend
    CDK->>AWS: Deploy a S3 + CloudFront
    Script->>Dev: Mostrar URL de CloudFront
```

## Components and Interfaces

### 1. Deployment Orchestrator (deploy-all script)

**Responsabilidades:**
- Verificación de prerrequisitos del entorno
- Orquestación del despliegue de múltiples stacks CDK
- Configuración dinámica del frontend con ARNs generados
- Manejo de errores y rollback

**Interfaces:**
- Input: Credenciales AWS configuradas, región objetivo
- Output: URL de CloudFront, ARNs de recursos, estado del despliegue

### 2. Infrastructure Stack (AgentCoreInfra)

**Recursos creados:**
- ECR Repository para imágenes de contenedores del agente
- CodeBuild Project para compilación automatizada
- IAM Roles con permisos mínimos necesarios
- S3 Bucket para artefactos de build

**CDK Configuration:**
```typescript
// Pseudocode de configuración CDK
const ecrRepo = new ecr.Repository(this, 'AgentRepository', {
  repositoryName: 'bedrock-agentcore-agent',
  imageScanOnPush: true
});

const buildProject = new codebuild.Project(this, 'AgentBuild', {
  source: codebuild.Source.gitHub({
    owner: 'aws-samples',
    repo: 'sample-amazon-bedrock-agentcore-fullstack-webapp'
  }),
  environment: {
    buildImage: codebuild.LinuxBuildImage.AMAZON_LINUX_2_ARM_3,
    privileged: true
  }
});
```

### 3. Authentication Stack (AgentCoreAuth)

**Recursos creados:**
- Cognito User Pool con políticas de contraseña configuradas
- User Pool Client para la aplicación React
- Configuración de verificación por email

**Configuración de Cognito:**
```typescript
// Pseudocode de configuración Cognito
const userPool = new cognito.UserPool(this, 'UserPool', {
  selfSignUpEnabled: true,
  signInAliases: { email: true },
  passwordPolicy: {
    minLength: 8,
    requireLowercase: true,
    requireUppercase: true,
    requireDigits: true
  },
  autoVerify: { email: true }
});

const userPoolClient = new cognito.UserPoolClient(this, 'UserPoolClient', {
  userPool,
  generateSecret: false,
  authFlows: {
    userSrp: true,
    userPassword: true
  }
});
```

### 4. Runtime Stack (AgentCoreRuntime)

**Componentes principales:**
- AgentCore Runtime con autenticación JWT integrada
- Lambda Waiter para sincronización de builds
- Configuración del agente Strands con herramientas

**AgentCore Configuration:**
```python
# Pseudocode de configuración del agente
agent_config = {
  "name": "bedrock-agentcore-demo",
  "runtime_config": {
    "container_image": ecr_image_uri,
    "cpu": 1024,
    "memory": 2048,
    "architecture": "ARM64"
  },
  "auth_config": {
    "type": "JWT",
    "cognito_user_pool_arn": user_pool_arn
  },
  "tools": [
    {"name": "calculator", "type": "python_function"},
    {"name": "weather", "type": "api_integration"}
  ]
}
```

### 5. Frontend Stack (AgentCoreFrontend)

**Recursos creados:**
- S3 Bucket configurado para hosting estático
- CloudFront Distribution con configuración SPA
- Build process con inyección de configuración

**Build Configuration:**
```javascript
// Pseudocode de configuración del build
const buildConfig = {
  VITE_AGENTCORE_ARN: agentcore_runtime_arn,
  VITE_COGNITO_USER_POOL_ID: user_pool_id,
  VITE_COGNITO_CLIENT_ID: user_pool_client_id,
  VITE_AWS_REGION: aws_region
};
```

### 6. Agent Implementation (Strands Framework)

**Herramientas integradas:**
- Calculator: Operaciones matemáticas básicas y complejas
- Weather: Consulta de información meteorológica

**Agent Code Structure:**
```python
# Pseudocode del agente
class StrandsAgent:
    def __init__(self):
        self.tools = [
            CalculatorTool(),
            WeatherTool()
        ]
    
    def process_request(self, user_input):
        # Procesar con Bedrock Claude
        response = self.bedrock_client.invoke_model(
            modelId="anthropic.claude-3-haiku-20240307-v1:0",
            body={"messages": [{"role": "user", "content": user_input}]}
        )
        return response
```

## Data Models

### User Authentication Flow

```typescript
interface CognitoUser {
  username: string;
  email: string;
  email_verified: boolean;
  sub: string;
}

interface JWTToken {
  access_token: string;
  id_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: "Bearer";
}
```

### Agent Request/Response

```typescript
interface AgentRequest {
  prompt: string;
  session_id?: string;
  context?: Record<string, any>;
}

interface AgentResponse {
  response: string;
  session_id: string;
  tool_calls?: ToolCall[];
  metadata: {
    model_used: string;
    processing_time: number;
    tokens_used: number;
  };
}

interface ToolCall {
  tool_name: string;
  input: Record<string, any>;
  output: any;
  execution_time: number;
}
```

### Deployment Configuration

```typescript
interface DeploymentConfig {
  aws_region: string;
  aws_account_id: string;
  stack_names: {
    infra: string;
    auth: string;
    runtime: string;
    frontend: string;
  };
  agentcore_config: {
    container_image: string;
    cpu: number;
    memory: number;
    architecture: "ARM64" | "X86_64";
  };
}
```

## Correctness Properties

*Una propiedad es una característica o comportamiento que debe mantenerse verdadero en todas las ejecuciones válidas de un sistema, esencialmente, una declaración formal sobre lo que el sistema debe hacer. Las propiedades sirven como puente entre las especificaciones legibles por humanos y las garantías de corrección verificables por máquinas.*

### Property 1: AWS Environment Validation
*Para cualquier* configuración de AWS CLI, cuando se ejecute la verificación de credenciales, el sistema debe confirmar que las credenciales son válidas y tienen los permisos necesarios, o proporcionar instrucciones específicas de configuración si fallan.
**Validates: Requirements 1.1, 1.4**

### Property 2: Version Compatibility Check
*Para cualquier* versión instalada de AWS CLI, el sistema debe validar que sea 2.31.13 o superior, o proporcionar instrucciones de actualización si es insuficiente.
**Validates: Requirements 1.2, 1.5**

### Property 3: Service Availability Validation
*Para cualquier* región de AWS configurada, el sistema debe verificar que AgentCore esté disponible en esa región antes de proceder con el despliegue.
**Validates: Requirements 1.3**

### Property 4: Repository Clone Completeness
*Para cualquier* operación de clonado del repositorio, todos los archivos esenciales del proyecto (scripts de despliegue, código CDK, código del agente, frontend) deben estar presentes después de la operación.
**Validates: Requirements 2.1**

### Property 5: Dependency Installation Completeness
*Para cualquier* instalación de dependencias (CDK o frontend), todos los paquetes requeridos deben instalarse correctamente y estar disponibles para uso.
**Validates: Requirements 2.2, 2.3**

### Property 6: CDK Bootstrap Success
*Para cualquier* cuenta y región de AWS, el bootstrap de CDK debe crear todos los recursos necesarios (bucket S3, roles IAM) o fallar con mensajes de error específicos.
**Validates: Requirements 3.1, 3.3**

### Property 7: Infrastructure Stack Deployment
*Para cualquier* despliegue del stack AgentCoreInfra, todos los recursos requeridos (ECR, CodeBuild, IAM roles, S3 bucket) deben crearse con la configuración correcta.
**Validates: Requirements 4.1, 4.2, 4.3, 4.4**

### Property 8: Authentication Stack Deployment
*Para cualquier* despliegue del stack AgentCoreAuth, el User Pool y User Pool Client de Cognito deben crearse con las políticas de contraseña y configuración de verificación correctas.
**Validates: Requirements 5.1, 5.2, 5.3**

### Property 9: Runtime Stack Deployment
*Para cualquier* despliegue del stack AgentCoreRuntime, el runtime de AgentCore debe crearse con autenticación JWT, herramientas configuradas, y autorizador de Cognito funcionando.
**Validates: Requirements 6.1, 6.2, 6.3**

### Property 10: Frontend Stack Deployment
*Para cualquier* despliegue del stack AgentCoreFrontend, el bucket S3 y distribución CloudFront deben crearse correctamente, y los archivos estáticos deben subirse con las variables de entorno apropiadas.
**Validates: Requirements 7.1, 7.2, 7.3, 7.4**

### Property 11: Resource ARN Propagation
*Para cualquier* despliegue exitoso de un stack, los ARNs y IDs de recursos generados deben propagarse correctamente a los stacks dependientes y al frontend.
**Validates: Requirements 4.5, 5.4, 6.4, 7.5**

### Property 12: Error Handling Consistency
*Para cualquier* error durante el despliegue, el sistema debe proporcionar mensajes específicos, accionables, y comandos de limpieza apropiados.
**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

### Property 13: Resource Cleanup Completeness
*Para cualquier* operación de limpieza, todos los stacks de CDK deben eliminarse en orden inverso, con confirmación de acciones destructivas, y instrucciones manuales si la eliminación automática falla.
**Validates: Requirements 10.1, 10.2, 10.3, 10.4**

## Error Handling

### Deployment Error Categories

1. **Environment Errors**
   - AWS CLI no configurado o versión insuficiente
   - Región no soportada para AgentCore
   - Permisos IAM insuficientes
   - Manejo: Verificación previa con mensajes específicos y comandos de solución

2. **Build Errors**
   - Fallo en CodeBuild durante construcción de imagen
   - Dependencias faltantes o incompatibles
   - Timeout en build (>15 minutos)
   - Manejo: Logs detallados de CloudWatch, reintentos automáticos, comandos de limpieza

3. **Stack Deployment Errors**
   - Recursos ya existentes con nombres conflictivos
   - Límites de servicio excedidos
   - Fallos de CloudFormation
   - Manejo: Rollback automático, logs de CloudFormation, sugerencias de resolución

4. **Integration Errors**
   - Fallos en propagación de ARNs entre stacks
   - Configuración incorrecta de autenticación
   - Problemas de conectividad entre servicios
   - Manejo: Validación de dependencias, verificación de configuración, tests de conectividad

### Error Recovery Strategies

```mermaid
graph TD
    Error[Error Detectado] --> Type{Tipo de Error}
    Type --> Env[Error de Entorno]
    Type --> Build[Error de Build]
    Type --> Stack[Error de Stack]
    Type --> Integration[Error de Integración]
    
    Env --> EnvFix[Mostrar instrucciones específicas]
    Build --> BuildRetry[Reintentar build]
    Stack --> StackRollback[Rollback automático]
    Integration --> IntegrationValidate[Validar dependencias]
    
    BuildRetry --> BuildSuccess{¿Éxito?}
    BuildSuccess -->|No| BuildCleanup[Limpieza manual]
    BuildSuccess -->|Sí| Continue[Continuar despliegue]
    
    StackRollback --> StackCleanup[Limpieza de recursos]
    IntegrationValidate --> IntegrationFix[Reconfigurar dependencias]
```

## Testing Strategy

### Dual Testing Approach

La estrategia de testing combina pruebas unitarias y pruebas basadas en propiedades para garantizar cobertura completa:

**Unit Tests:**
- Verifican ejemplos específicos y casos edge
- Validan flujos de integración entre componentes
- Prueban condiciones de error específicas
- Se enfocan en casos concretos y demostrables

**Property-Based Tests:**
- Verifican propiedades universales a través de múltiples inputs
- Usan generación aleatoria para cobertura exhaustiva
- Validan invariantes del sistema
- Se ejecutan con mínimo 100 iteraciones por propiedad

### Testing Framework Configuration

**Framework:** pytest con hypothesis para property-based testing
**Configuración mínima:** 100 iteraciones por test de propiedad
**Etiquetado:** Cada test de propiedad debe referenciar su propiedad de diseño

Formato de etiquetas: **Feature: bedrock-agentcore-deployment, Property {number}: {property_text}**

### Test Categories

1. **Environment Validation Tests**
   - Unit: Casos específicos de configuración AWS CLI
   - Property: Validación de credenciales para cualquier configuración

2. **Deployment Process Tests**
   - Unit: Despliegue de stacks individuales con configuraciones conocidas
   - Property: Integridad de despliegue para cualquier configuración válida

3. **Integration Tests**
   - Unit: Flujos específicos de autenticación y comunicación
   - Property: Propagación correcta de ARNs entre cualquier combinación de stacks

4. **Error Handling Tests**
   - Unit: Casos específicos de error conocidos
   - Property: Manejo consistente de errores para cualquier tipo de fallo

5. **Cleanup Tests**
   - Unit: Limpieza de configuraciones específicas
   - Property: Eliminación completa para cualquier estado de despliegue

### Test Environment Requirements

- Cuenta AWS de testing con permisos completos
- Múltiples regiones para testing de disponibilidad
- Simuladores de fallos para testing de error handling
- Cleanup automático después de cada test suite
