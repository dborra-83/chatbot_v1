import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as opensearchserverless from 'aws-cdk-lib/aws-opensearchserverless';
import * as bedrock from 'aws-cdk-lib/aws-bedrock';
import { Construct } from 'constructs';

export interface AgentCoreRAGStackProps extends cdk.StackProps {
  // Props from existing stacks if needed
}

export class AgentCoreRAGStack extends cdk.Stack {
  public readonly documentsBucketName: string;
  public readonly chunksBucketName: string;
  public readonly knowledgeBaseId: string;
  public readonly vectorCollectionArn: string;

  constructor(scope: Construct, id: string, props?: AgentCoreRAGStackProps) {
    super(scope, id, props);

    // 1. S3 Bucket for PDF Documents
    const documentsBucket = new s3.Bucket(this, 'DocumentsBucket', {
      bucketName: `agentcore-documents-${this.account}-${this.region}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      versioned: true,
      lifecycleRules: [{
        id: 'DeleteOldVersions',
        noncurrentVersionExpiration: cdk.Duration.days(30),
      }],
      cors: [{
        allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.POST],
        allowedOrigins: ['*'],
        allowedHeaders: ['*'],
      }],
    });

    // 2. S3 Bucket for Processed Chunks
    const chunksBucket = new s3.Bucket(this, 'ChunksBucket', {
      bucketName: `agentcore-chunks-${this.account}-${this.region}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      lifecycleRules: [{
        id: 'DeleteOldChunks',
        expiration: cdk.Duration.days(90),
      }],
    });

    // 3. SQS Queue for Document Processing
    const processingQueue = new sqs.Queue(this, 'DocumentProcessingQueue', {
      queueName: 'agentcore-document-processing',
      visibilityTimeout: cdk.Duration.minutes(15), // Match Lambda timeout
      retentionPeriod: cdk.Duration.days(14),
      deadLetterQueue: {
        queue: new sqs.Queue(this, 'DocumentProcessingDLQ', {
          queueName: 'agentcore-document-processing-dlq',
          retentionPeriod: cdk.Duration.days(14),
        }),
        maxReceiveCount: 3,
      },
    });

    // 4. IAM Role for Document Processor Lambda
    const processorRole = new iam.Role(this, 'DocumentProcessorRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'Role for document processing Lambda function',
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName('service-role/AWSLambdaBasicExecutionRole'),
      ],
    });

    // Grant permissions to processor role
    documentsBucket.grantRead(processorRole);
    chunksBucket.grantWrite(processorRole);
    processingQueue.grantConsumeMessages(processorRole);

    // Bedrock permissions for embeddings
    processorRole.addToPolicy(new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      actions: [
        'bedrock:InvokeModel',
        'bedrock:InvokeModelWithResponseStream',
      ],
      resources: [
        `arn:aws:bedrock:${this.region}::foundation-model/amazon.titan-embed-text-v2:0`,
      ],
    }));

    // 5. Document Processor Lambda Function
    const documentProcessor = new lambda.Function(this, 'DocumentProcessor', {
      functionName: 'agentcore-document-processor',
      runtime: lambda.Runtime.PYTHON_3_11,
      handler: 'index.handler',
      code: lambda.Code.fromInline(`
import json
import boto3
import logging
from typing import Dict, List, Any
import os

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

def handler(event, context):
    """
    Process PDF documents from S3 events
    """
    logger.info(f"Received event: {json.dumps(event)}")
    
    try:
        # Process SQS messages
        for record in event.get('Records', []):
            if record.get('eventSource') == 'aws:sqs':
                # Parse S3 event from SQS message
                message_body = json.loads(record['body'])
                s3_records = message_body.get('Records', [])
                
                for s3_record in s3_records:
                    bucket_name = s3_record['s3']['bucket']['name']
                    object_key = s3_record['s3']['object']['key']
                    
                    logger.info(f"Processing document: {bucket_name}/{object_key}")
                    
                    # Validate PDF file
                    if not object_key.lower().endswith('.pdf'):
                        logger.warning(f"Skipping non-PDF file: {object_key}")
                        continue
                    
                    # Process the document
                    result = process_document(bucket_name, object_key)
                    logger.info(f"Processing result: {result}")
        
        return {
            'statusCode': 200,
            'body': json.dumps({'message': 'Documents processed successfully'})
        }
        
    except Exception as e:
        logger.error(f"Error processing documents: {str(e)}")
        raise

def process_document(bucket_name: str, object_key: str) -> Dict[str, Any]:
    """
    Process a single PDF document
    """
    # Placeholder implementation - will be enhanced in next tasks
    logger.info(f"Processing document {object_key} from bucket {bucket_name}")
    
    # TODO: Implement PDF text extraction
    # TODO: Implement text chunking
    # TODO: Generate embeddings
    # TODO: Store chunks in S3
    
    return {
        'document': object_key,
        'status': 'processed',
        'chunks_created': 0  # Placeholder
    }
      `),
      timeout: cdk.Duration.minutes(15),
      memorySize: 1024,
      role: processorRole,
      environment: {
        'DOCUMENTS_BUCKET': documentsBucket.bucketName,
        'CHUNKS_BUCKET': chunksBucket.bucketName,
        'PROCESSING_QUEUE_URL': processingQueue.queueUrl,
      },
    });

    // 6. Connect SQS to Lambda
    documentProcessor.addEventSource(
      new lambdaEventSources.SqsEventSource(processingQueue, {
        batchSize: 1, // Process one document at a time
        maxBatchingWindow: cdk.Duration.seconds(5),
      })
    );

    // 7. S3 Event Notification to SQS
    documentsBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.SqsDestination(processingQueue),
      { suffix: '.pdf' } // Only PDF files
    );

    // 8. OpenSearch Serverless Collection for Vector Store
    const vectorCollection = new opensearchserverless.CfnCollection(this, 'VectorCollection', {
      name: 'agentcore-vectors',
      description: 'Vector collection for AgentCore RAG embeddings',
      type: 'VECTORSEARCH',
      tags: [{
        key: 'Project',
        value: 'AgentCore-RAG',
      }],
    });

    // 9. OpenSearch Serverless Access Policy
    const accessPolicy = new opensearchserverless.CfnAccessPolicy(this, 'VectorAccessPolicy', {
      name: 'agentcore-vectors-access',
      type: 'data',
      policy: JSON.stringify([{
        Rules: [{
          Resource: [`collection/agentcore-vectors`],
          Permission: [
            'aoss:CreateCollectionItems',
            'aoss:DeleteCollectionItems',
            'aoss:UpdateCollectionItems',
            'aoss:DescribeCollectionItems',
          ],
          ResourceType: 'collection',
        }, {
          Resource: [`index/agentcore-vectors/*`],
          Permission: [
            'aoss:CreateIndex',
            'aoss:DeleteIndex',
            'aoss:UpdateIndex',
            'aoss:DescribeIndex',
            'aoss:ReadDocument',
            'aoss:WriteDocument',
          ],
          ResourceType: 'index',
        }],
        Principal: [
          this.formatArn({
            service: 'iam',
            resource: 'root',
            region: '',
          }),
        ],
      }]),
    });

    // 10. Network Security Policy for OpenSearch
    const networkPolicy = new opensearchserverless.CfnSecurityPolicy(this, 'VectorNetworkPolicy', {
      name: 'agentcore-vectors-network',
      type: 'network',
      policy: JSON.stringify([{
        Rules: [{
          Resource: [`collection/agentcore-vectors`],
          ResourceType: 'collection',
        }],
        AllowFromPublic: true,
      }]),
    });

    // 11. Encryption Policy for OpenSearch
    const encryptionPolicy = new opensearchserverless.CfnSecurityPolicy(this, 'VectorEncryptionPolicy', {
      name: 'agentcore-vectors-encryption',
      type: 'encryption',
      policy: JSON.stringify({
        Rules: [{
          Resource: [`collection/agentcore-vectors`],
          ResourceType: 'collection',
        }],
        AWSOwnedKey: true,
      }),
    });

    // Ensure policies are created before collection
    vectorCollection.addDependency(accessPolicy);
    vectorCollection.addDependency(networkPolicy);
    vectorCollection.addDependency(encryptionPolicy);

    // Store outputs for other stacks
    this.documentsBucketName = documentsBucket.bucketName;
    this.chunksBucketName = chunksBucket.bucketName;
    this.vectorCollectionArn = vectorCollection.attrArn;

    // Outputs
    new cdk.CfnOutput(this, 'DocumentsBucketName', {
      value: documentsBucket.bucketName,
      description: 'S3 bucket for PDF documents',
      exportName: 'AgentCoreRAG-DocumentsBucket',
    });

    new cdk.CfnOutput(this, 'ChunksBucketName', {
      value: chunksBucket.bucketName,
      description: 'S3 bucket for processed chunks',
      exportName: 'AgentCoreRAG-ChunksBucket',
    });

    new cdk.CfnOutput(this, 'VectorCollectionArn', {
      value: vectorCollection.attrArn,
      description: 'OpenSearch Serverless collection ARN',
      exportName: 'AgentCoreRAG-VectorCollection',
    });

    new cdk.CfnOutput(this, 'VectorCollectionEndpoint', {
      value: vectorCollection.attrCollectionEndpoint,
      description: 'OpenSearch Serverless collection endpoint',
      exportName: 'AgentCoreRAG-VectorEndpoint',
    });

    new cdk.CfnOutput(this, 'ProcessingQueueUrl', {
      value: processingQueue.queueUrl,
      description: 'SQS queue for document processing',
      exportName: 'AgentCoreRAG-ProcessingQueue',
    });
  }
}