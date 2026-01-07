# Design Document: AgentCore RAG con Documentos PDF

## Overview

Este diseño implementa capacidades de Retrieval Augmented Generation (RAG) sobre el proyecto AgentCore existente, permitiendo respuestas basadas en documentos PDF cargados dinámicamente en S3. La solución utiliza servicios nativos de AWS para mantener el enfoque serverless y se integra sin romper la funcionalidad actual.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph "Frontend Existente"
        UI[React App]
        CF[CloudFront]
    end
    
    subgraph "AgentCore Existente"
        AC[AgentCore Runtime]
        CG[Cognito Auth]
    end
    
    subgraph "Nueva Infraestructura RAG"
        S3D[S3 Documents Bucket]
        L1[Lambda Processor]
        KB[Bedrock Knowledge Base]
        OS[OpenSearch Serverless]
        S3C[S3 Chunks Bucket]
    end
    
    subgraph "AWS Bedrock"
        EMB[Titan Embeddings]
        LLM[Claude 3.5 Sonnet]
    end
    
    UI --> CF
    CF --> AC
    AC --> CG
    AC --> KB
    S3D --> L1
    L1 --> S3C
    KB --> OS
    KB --> EMB
    AC --> LLM
    
    style S3D fill:#e1f5fe
    style KB fill:#f3e5f5
    style OS fill:#fff3e0
```

### Detailed Component Architecture

```mermaid
graph TB
    subgraph "Document Processing Pipeline"
        S3[S3 Documents]
        SQS[SQS Queue]
        LP[Lambda Processor]
        TC[Text Chunker]
        S3C[S3 Chunks]
    end
    
    subgraph "Knowledge Base"
        KB[Bedrock KB]
        OSS[OpenSearch Serverless]
        EMB[Titan Embeddings]
    end
    
    subgraph "AgentCore Integration"
        AC[AgentCore Runtime]
        RT[RAG Tool]
        QE[Query Engine]
    end
    
    S3 -->|S3 Event| SQS
    SQS --> LP
    LP --> TC
    TC --> S3C
    S3C -->|Auto Sync| KB
    KB --> OSS
    KB --> EMB
    
    AC --> RT
    RT --> QE
    QE --> KB
    KB --> QE
    QE --> RT
    RT --> AC
```

## Components and Interfaces

### 1. Document Processing Pipeline

#### S3 Documents Bucket
- **Propósito**: Almacenar documentos PDF fuente
- **Configuración**: 
  - Event notifications hacia SQS
  - Lifecycle policies para archivado
  - Versionado habilitado
- **Estructura**: `documents/{timestamp}-{filename}.pdf`

#### Lambda Document Processor
- **Runtime**: Python 3.11
- **Memoria**: 1024 MB
- **Timeout**: 15 minutos
- **Triggers**: SQS messages from S3 events
- **Funciones**:
  - Extraer texto de PDFs usando PyPDF2/pdfplumber
  - Dividir texto en chunks de 1000 tokens
  - Generar metadatos (filename, page, timestamp)
  - Guardar chunks en S3 con formato JSON

#### Text Chunking Strategy
```python
# Estrategia de chunking optimizada
CHUNK_SIZE = 1000  # tokens
CHUNK_OVERLAP = 200  # tokens overlap
MAX_CHUNK_SIZE = 1500  # tokens máximo
```

### 2. Knowledge Base Infrastructure

#### Amazon Bedrock Knowledge Base
- **Embedding Model**: `amazon.titan-embed-text-v2:0`
- **Vector Dimensions**: 1024
- **Data Source**: S3 Chunks Bucket
- **Sync Strategy**: Automatic on S3 changes
- **Retrieval Configuration**:
  - Top-K: 5 chunks
  - Score threshold: 0.7
  - Metadata filtering enabled

#### OpenSearch Serverless Collection
- **Type**: Vector search optimized
- **Index Mapping**: 
  - Vector field: 1024 dimensions
  - Metadata fields: filename, page, timestamp
- **Security**: IAM-based access
- **Scaling**: Automatic based on usage

### 3. AgentCore Integration

#### RAG Tool Implementation
```python
@tool
def search_documents(query: str) -> str:
    """
    Busca información en los documentos cargados usando RAG.
    
    Args:
        query: La pregunta o consulta del usuario
        
    Returns:
        Información relevante encontrada en los documentos
    """
    # Implementation details in tasks
```

#### Query Processing Flow
1. **Query Analysis**: Determinar si requiere RAG
2. **Semantic Search**: Buscar chunks relevantes
3. **Context Assembly**: Combinar chunks con metadatos
4. **LLM Augmentation**: Generar respuesta contextualizada
5. **Response Formatting**: Incluir referencias fuente

## Data Models

### Document Metadata
```json
{
  "document_id": "uuid",
  "filename": "documento.pdf",
  "upload_timestamp": "2024-01-07T10:00:00Z",
  "total_pages": 25,
  "file_size": 2048576,
  "processing_status": "completed",
  "chunk_count": 45
}
```

### Text Chunk
```json
{
  "chunk_id": "uuid",
  "document_id": "uuid", 
  "content": "texto del chunk...",
  "page_number": 5,
  "chunk_index": 12,
  "token_count": 950,
  "metadata": {
    "filename": "documento.pdf",
    "section": "Capítulo 3"
  }
}
```

### RAG Query Response
```json
{
  "query": "¿Cuál es el proceso de...?",
  "relevant_chunks": [
    {
      "content": "texto relevante...",
      "source": "documento.pdf",
      "page": 5,
      "confidence": 0.85
    }
  ],
  "synthesized_answer": "Basado en los documentos...",
  "sources": ["documento.pdf:5", "otro.pdf:12"]
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

Después de analizar todos los criterios de aceptación, he identificado las siguientes propiedades clave, eliminando redundancias:

**Propiedades consolidadas**:
- Las propiedades 1.1-1.5 se pueden combinar en una propiedad de "Pipeline de procesamiento completo"
- Las propiedades 2.1-2.4 se combinan en "Búsqueda semántica end-to-end"
- Las propiedades 3.1-3.5 forman una "Compatibilidad e integración robusta"
- Las propiedades 4.1-4.5 se consolidan en "Procesamiento automático de documentos"
- Las propiedades 6.1-6.5 se combinan en "Gestión consistente de múltiples documentos"

### Core Properties

**Property 1: Document Processing Pipeline**
*For any* valid PDF document uploaded to S3, the system should automatically process it through the complete pipeline: detection → text extraction → chunking → embedding generation → vector store storage with metadata
**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 4.1, 4.2, 4.3, 4.4, 4.5**

**Property 2: Semantic Search Completeness**
*For any* user query, the system should generate query embeddings, search the vector store, retrieve relevant chunks with metadata, and return contextual information
**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

**Property 3: Backward Compatibility**
*For any* existing AgentCore functionality (calculator, weather), the system should continue working exactly as before when RAG is implemented
**Validates: Requirements 3.1, 3.2**

**Property 4: RAG Priority and Fallback**
*For any* query that could be answered by documents, the system should prioritize RAG results, but gracefully fall back to base knowledge when RAG fails or finds no relevant information
**Validates: Requirements 3.3, 3.4, 3.5**

**Property 5: Document Consistency**
*For any* document replacement or deletion in S3, the vector store should automatically update to maintain consistency (replace old embeddings or remove deleted document embeddings)
**Validates: Requirements 1.5, 6.4, 6.5**

**Property 6: Multi-Document Indexing**
*For any* collection of PDF documents in S3, the system should index all documents and consider all available sources when searching
**Validates: Requirements 6.1, 6.2**

**Property 7: Source Attribution**
*For any* RAG-generated response, the system should include references to source documents with specific page or section information when available
**Validates: Requirements 5.1, 5.2**

**Property 8: Information Synthesis**
*For any* query with multiple relevant sources, the system should coherently combine information and indicate confidence levels appropriately
**Validates: Requirements 5.3, 5.4**

**Property 9: Scalability Maintenance**
*For any* increase in document volume or query load, the system should maintain consistent performance through proper indexing and resource management
**Validates: Requirements 7.3, 7.4**

**Property 10: Comprehensive Monitoring**
*For any* system operation (document processing, searches, errors), the system should log appropriate metrics and generate alerts with sufficient context for debugging
**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**

## Error Handling

### Document Processing Errors
- **Invalid PDF Format**: Log error, skip processing, notify administrators
- **Text Extraction Failure**: Retry with alternative libraries, fallback to OCR if needed
- **Embedding Generation Failure**: Retry with exponential backoff, alert on persistent failures
- **Vector Store Connection Issues**: Implement circuit breaker pattern, queue operations for retry

### Query Processing Errors
- **RAG Service Unavailable**: Graceful degradation to base AgentCore functionality
- **Vector Search Timeout**: Return partial results with timeout indication
- **Context Assembly Failure**: Return raw chunks with error indication
- **LLM Generation Error**: Provide search results without synthesis

### Data Consistency Errors
- **S3-Vector Store Sync Issues**: Implement reconciliation jobs, alert on drift detection
- **Duplicate Document Handling**: Use document fingerprinting to detect and merge duplicates
- **Metadata Corruption**: Validate metadata integrity, rebuild from source when needed

## Testing Strategy

### Dual Testing Approach
La implementación utilizará tanto unit tests como property-based tests para garantizar cobertura completa:

**Unit Tests**: Verificarán ejemplos específicos, casos edge, y condiciones de error
**Property Tests**: Validarán propiedades universales a través de múltiples inputs generados

### Property-Based Testing Configuration
- **Framework**: Hypothesis (Python) para Lambda functions, fast-check (TypeScript) para frontend
- **Iterations**: Mínimo 100 iteraciones por test de propiedad
- **Test Tags**: Cada test referenciará su propiedad del documento de diseño
- **Formato**: `**Feature: agentcore-rag-documents, Property {number}: {property_text}**`

### Testing Scope
- **Document Processing Pipeline**: Tests de propiedades para validar procesamiento completo
- **RAG Integration**: Tests de compatibilidad con AgentCore existente
- **Performance**: Tests de ejemplo para límites de tiempo específicos
- **Error Scenarios**: Tests de robustez para manejo de fallos

## Technical Analysis

### Complexity Assessment: **MEDIA**

**Componentes Triviales**:
- S3 bucket setup y event notifications
- Lambda básico para procesamiento de PDFs
- Integración con Bedrock Knowledge Base (servicio gestionado)

**Componentes Delicados**:
- **Text chunking strategy**: Requiere optimización para calidad de embeddings
- **Query classification**: Determinar cuándo usar RAG vs conocimiento base
- **Context assembly**: Combinar múltiples chunks coherentemente
- **AgentCore tool integration**: Modificar el agente sin romper funcionalidad existente

### AWS Services Integration

**Servicios Nuevos Requeridos**:
- **Amazon Bedrock Knowledge Base**: Servicio gestionado para RAG
- **OpenSearch Serverless**: Vector store para embeddings
- **Lambda**: Procesamiento de documentos
- **SQS**: Queue para eventos de S3
- **CloudWatch**: Monitoreo y alertas

**Servicios Existentes Reutilizados**:
- **S3**: Nuevo bucket para documentos (reutiliza infraestructura)
- **IAM**: Extender roles existentes
- **Bedrock**: Usar modelos ya configurados (Claude + Titan Embeddings)
- **CDK**: Extender stacks existentes

### Implementation Strategy

#### Fase 1: MVP Básico (2-3 semanas)
- **Alcance**: Solo PDFs, carga manual en S3, sin UI de gestión
- **Componentes**: 
  - S3 bucket + Lambda processor
  - Bedrock Knowledge Base básico
  - RAG tool en AgentCore
- **Validación**: Preguntas simples sobre un documento

#### Fase 2: Automatización (1-2 semanas)
- **Alcance**: Procesamiento automático, múltiples documentos
- **Componentes**:
  - SQS + event-driven processing
  - Metadata management
  - Error handling robusto
- **Validación**: Múltiples documentos, actualizaciones automáticas

#### Fase 3: Optimización (2-3 semanas)
- **Alcance**: Performance, monitoreo, UI de gestión
- **Componentes**:
  - CloudWatch dashboards
  - Chunking strategy optimization
  - Frontend para gestión de documentos
- **Validación**: Carga de trabajo realista, métricas de performance

### Integration Points

#### AgentCore Modification
```python
# Extensión mínima requerida en strands_agent.py
@tool
def search_documents(query: str) -> str:
    """Busca información en documentos cargados"""
    # Implementación RAG

# Modificación del system prompt
system_prompt = """
Eres un asistente útil e inteligente. Tienes acceso a:
1. Calculadora matemática
2. Información del clima  
3. Documentos cargados (usa search_documents para consultar)

Prioriza información de documentos cuando sea relevante.
"""
```

#### CDK Stack Extension
- **Nuevo Stack**: `AgentCoreRAGStack` que extiende infraestructura existente
- **Dependencies**: Reutiliza outputs de stacks existentes
- **Minimal Changes**: No modifica stacks actuales, solo agrega nuevos recursos

### Risk Mitigation

**Riesgos Técnicos**:
- **Performance degradation**: Implementar circuit breakers y timeouts
- **Cost escalation**: Configurar límites y alertas de costos
- **Data consistency**: Implementar reconciliación automática

**Riesgos de Integración**:
- **AgentCore compatibility**: Extensive testing con funcionalidad existente
- **Authentication flow**: Reutilizar Cognito existente sin modificaciones
- **Frontend impact**: Cambios mínimos, funcionalidad opcional

### Success Metrics

**Métricas Técnicas**:
- Document processing time: < 5 min para 100 páginas
- Query response time: < 3 segundos
- RAG accuracy: > 85% respuestas relevantes
- System availability: > 99.5%

**Métricas de Negocio**:
- User adoption: % de queries que usan RAG
- Document utilization: % de documentos consultados
- User satisfaction: Feedback sobre calidad de respuestas

<function_calls>
<invoke name="prework">
<parameter name="featureName">agentcore-rag-documents