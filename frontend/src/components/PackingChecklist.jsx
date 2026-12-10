import React, { useState, useEffect } from 'react';
import { Briefcase, Check, Plus, Trash2, RotateCcw, X } from 'lucide-react';

const PackingChecklist = ({ checklist = [], onUpdateChecklist, destination = 'Goa', onClose }) => {
  const [items, setItems] = useState(checklist);

  useEffect(() => {
    setItems(Array.isArray(checklist) ? checklist : []);
  }, [checklist]);
  const [activeCategory, setActiveCategory] = useState('All');
  const [customInput, setCustomInput] = useState('');
  const [customCat, setCustomCat] = useState('Essentials');

  const categories = ['All', ...new Set(items.map((i) => i.category || 'Essentials'))];

  const handleToggle = (id) => {
    const updated = items.map((item) =>
      item.id === id ? { ...item, completed: !item.completed } : item
    );
    setItems(updated);
    if (onUpdateChecklist) onUpdateChecklist(updated);
  };

  const handleAddItem = (e) => {
    e.preventDefault();
    if (!customInput.trim()) return;

    const newItem = {
      id: `custom-${Date.now()}`,
      item: customInput.trim(),
      category: customCat,
      completed: false
    };

    const updated = [...items, newItem];
    setItems(updated);
    setCustomInput('');
    if (onUpdateChecklist) onUpdateChecklist(updated);
  };

  const handleDeleteItem = (id) => {
    const updated = items.filter((item) => item.id !== id);
    setItems(updated);
    if (onUpdateChecklist) onUpdateChecklist(updated);
  };

  const handleReset = () => {
    if (!window.confirm('Reset all items to unpacked?')) return;
    const updated = items.map((i) => ({ ...i, completed: false }));
    setItems(updated);
    if (onUpdateChecklist) onUpdateChecklist(updated);
  };

  const completedCount = items.filter((i) => i.completed).length;
  const progressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const filteredItems = activeCategory === 'All' 
    ? items 
    : items.filter((i) => i.category === activeCategory);

  return (
    <div className="packing-modal-backdrop" onClick={onClose}>
      <div className="packing-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="packing-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Briefcase size={22} color="#FF6B00" />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
                Smart Packing Checklist: {destination}
              </h3>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Weather & activity tailored essentials
              </span>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="btn-icon-close"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="packing-progress-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 600 }}>
            <span>Packed: {completedCount} / {items.length} items</span>
            <span style={{ color: progressPercent === 100 ? '#10B981' : '#FF8A3D' }}>{progressPercent}% Complete</span>
          </div>
          <div className="progress-bar-bg">
            <div 
              className="progress-bar-fill" 
              style={{ width: `${progressPercent}%`, backgroundColor: progressPercent === 100 ? '#10B981' : '#FF6B00' }}
            ></div>
          </div>
        </div>

        {/* Categories Bar */}
        <div className="packing-categories-bar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`cat-pill ${activeCategory === cat ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Add custom item form */}
        <form onSubmit={handleAddItem} className="add-packing-item-form">
          <input
            type="text"
            className="form-input"
            placeholder="Add custom packing item (e.g. Travel pillow, DSLR)..."
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            style={{ flex: 1, padding: '0.5rem 0.8rem', fontSize: '0.85rem' }}
          />
          <select
            className="form-input"
            value={customCat}
            onChange={(e) => setCustomCat(e.target.value)}
            style={{ width: '130px', padding: '0.5rem', fontSize: '0.85rem' }}
          >
            <option value="Essentials">Essentials</option>
            <option value="Clothing">Clothing</option>
            <option value="Toiletries">Toiletries</option>
            <option value="Electronics">Electronics</option>
            <option value="Gear">Gear</option>
            <option value="Documents">Documents</option>
          </select>
          <button type="submit" className="btn btn-primary" style={{ padding: '0.5rem 1rem', width: 'auto' }}>
            <Plus size={16} />
            <span>Add</span>
          </button>
        </form>

        {/* Checklist Items Container */}
        <div className="packing-items-list">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className={`packing-item-row ${item.completed ? 'completed' : ''}`}
              onClick={() => handleToggle(item.id)}
            >
              <div className={`checkbox-custom ${item.completed ? 'checked' : ''}`}>
                {item.completed && <Check size={14} color="#FFFFFF" />}
              </div>
              <div className="packing-item-content">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="packing-item-text">{item.item || item.name}</span>
                  {item.quantity > 1 && (
                    <span style={{ fontSize: '0.72rem', color: '#FDBA74', fontWeight: 600 }}>
                      ×{item.quantity} {item.quantityScope === 'group' ? '(group)' : '(per person)'}
                    </span>
                  )}
                  {item.priority && (
                    <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: item.priority === 'essential' ? 'rgba(239,68,68,0.18)' : 'rgba(56,189,248,0.15)', color: item.priority === 'essential' ? '#FCA5A5' : '#7DD3FC', textTransform: 'capitalize' }}>
                      {item.priority}
                    </span>
                  )}
                  <span className="packing-category-tag">{item.category}</span>
                </div>
                {Array.isArray(item.reasons) && item.reasons.length > 0 && (
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                    {item.reasons.join(' ')}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn-delete-packing-item"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteItem(item.id);
                }}
                title="Remove item"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {filteredItems.length === 0 && (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
              No items in this category.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="packing-modal-footer">
          <button 
            type="button" 
            onClick={handleReset} 
            className="btn btn-secondary" 
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <RotateCcw size={15} />
            <span>Reset All</span>
          </button>
          <button 
            type="button" 
            onClick={onClose} 
            className="btn btn-primary" 
            style={{ width: 'auto', padding: '0.5rem 1.5rem' }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default PackingChecklist;
