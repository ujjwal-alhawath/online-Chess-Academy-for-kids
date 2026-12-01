import fs from 'fs';
import path from 'path';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { ML_FEATURE_KEYS, MLFeatureService } from '../services/mlFeature.service';

async function runDatasetExport() {
  console.log('\n=== CHESS HERO ML: TEMPORAL DATASET GENERATION (ZERO PII) ===\n');

  try {
    await connectDatabase();

    const { rows, stats } = await MLFeatureService.generateHistoricalDataset();

    const datasetsDir = path.resolve(__dirname, '../../../ml/datasets');
    fs.mkdirSync(datasetsDir, { recursive: true });

    const datasetPath = path.join(datasetsDir, 'real_learning_risk_dataset.json');
    const reportPath = path.join(datasetsDir, 'dataset_report.json');

    const payload = {
      metadata: {
        ...stats,
        featureKeys: ML_FEATURE_KEYS,
        source: 'REAL_MONGODB_CHESS_HERO',
        piiExcluded: true,
        targetDefinition:
          'Binary struggle risk (1 = unsolved/failed/mistakes>=2/hints>=2 or lesson score<70; 0 = clean solve/pass)',
      },
      rows,
    };

    fs.writeFileSync(datasetPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.writeFileSync(reportPath, JSON.stringify(payload.metadata, null, 2), 'utf-8');

    console.log('[Dataset Statistics]');
    console.log(`  Students scanned:               ${stats.totalStudentsScanned}`);
    console.log(`  Students insufficient history:  ${stats.studentsWithInsufficientHistory}`);
    console.log(`  Candidate outcome events:       ${stats.totalCandidateOutcomes}`);
    console.log(`  Temporal non-PII training rows: ${stats.totalRows}`);
    console.log(`  Class 1 (elevated struggle):    ${stats.positiveCount}`);
    console.log(`  Class 0 (ready / succeeded):    ${stats.negativeCount}`);
    console.log(`  Positive rate:                  ${(stats.positiveRate * 100).toFixed(1)}%`);
    console.log(`  Minimum required for training:  ${stats.minRequiredRows}`);
    console.log(
      `  Production training readiness:  ${stats.readyForProductionTraining ? 'READY' : 'NOT_READY (INSUFFICIENT_DATA)'}`
    );
    console.log(`  Written dataset -> ${datasetPath}`);
    console.log(`  Written report  -> ${reportPath}\n`);
  } catch (err) {
    console.error('❌ ML Dataset generation failed:', err);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

runDatasetExport();
