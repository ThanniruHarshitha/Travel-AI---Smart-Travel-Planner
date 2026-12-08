import React, { useState } from 'react';
import { Edit3, Plus, X, AlertCircle } from 'lucide-react';
import { validateActivityCostInput } from '../utils/budgetFormatters';

const EditActivityModal = ({ activity = null, dayNumber = 1, isNew = false, currency = 'INR', onSave, onClose }) => {
  const [formData, setFormData] = useState({
    time: activity?.time || 'Morning',
    title: activity?.title || '',
    description: activity?.description || '',
    location: activity?.location || '',
    estimatedCost: activity?.estimatedCost || 'Free',
    tips: activity?.tips || ''
  });
  const [formError, setFormError] = useState('');

  const handleChange = (e) => {
    setFormError('');
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.description.trim()) {
      setFormError('Please fill in both activity title and description.');
      return;
    }
    const costCheck = validateActivityCostInput(formData.estimatedCost, currency);
    if (!costCheck.valid) {
      setFormError(costCheck.message);
      return;
    }
    onSave(formData);
  };

  return (
    <div className="packing-modal-backdrop" onClick={onClose}>
      <div className="packing-modal-card" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
        <div className="packing-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {isNew ? <Plus size={20} color="#FF6B00" /> : <Edit3 size={20} color="#FF6B00" />}
            <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>
              {isNew ? `Add Activity to Day ${dayNumber}` : `Edit Activity: Day ${dayNumber}`}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="btn-icon-close" title="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '0.5rem' }}>
          {formError && (
            <div className="alert alert-error" style={{ margin: 0, fontSize: '0.83rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={16} />
              <span>{formError}</span>
            </div>
          )}
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Time Slot</label>
            <select
              name="time"
              value={formData.time}
              onChange={handleChange}
              className="form-input"
            >
              <option value="Morning">Morning</option>
              <option value="Afternoon">Afternoon</option>
              <option value="Evening">Evening</option>
            </select>
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Activity Title</label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              className="form-input"
              placeholder="e.g. Scuba Diving at Grand Island"
              required
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Location / Landmark</label>
            <input
              type="text"
              name="location"
              value={formData.location}
              onChange={handleChange}
              className="form-input"
              placeholder="e.g. Sinquerim Jetty, North Goa"
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Estimated Cost</label>
            <input
              type="text"
              name="estimatedCost"
              value={formData.estimatedCost}
              onChange={handleChange}
              className="form-input"
              placeholder="e.g. ₹1,200 or Free"
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Description</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              className="form-input"
              rows={3}
              placeholder="Describe the activity..."
              required
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Insider Travel Tip (Optional)</label>
            <input
              type="text"
              name="tips"
              value={formData.tips}
              onChange={handleChange}
              className="form-input"
              placeholder="e.g. Book morning slots for clearest underwater visibility."
            />
          </div>

          <div className="packing-modal-footer" style={{ marginTop: '0.5rem' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" style={{ width: 'auto' }}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" style={{ width: 'auto' }}>
              Save Activity
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default EditActivityModal;
